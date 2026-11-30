#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/ffp-ci-proof.mjs
//
// Proves the filing fee protection, case by case. Each case prints PASS or FAIL with the code it
// got; the script exits 1 when any case fails. The Stripe test objects and test users it makes are
// cleaned up at the end, also after a failure.
//
// Usage:
//   npm run test:ffpProof-simulator
//   npm run test:ffpProof-ci                     (the ci apex, from .env.ci's DIY_SUBMIT_BASE_URL)
//   DIY_SUBMIT_BASE_URL=https://ci-<set>.submit.diyaccounting.co.uk/ npm run test:ffpProof-ci
//   node scripts/ffp-ci-proof.mjs --target ci --base-url <url> --env ci   (with .env.ci loaded)
//
// --target simulator (the default) runs the protection's own handlers in this process: the fee
// checkout (billingActivityCheckoutPost.js) and the Stripe webhook (billingWebhookPost.js), against
// a local DynamoDB and the Stripe stand-in in app/test-support/stripeSimulator.js. Each Stripe event
// is signed and sent to the webhook handler as Stripe would send it.
//
// --target ci drives a deployed ci set: durable Cognito test users from
// scripts/ensure-cognito-test-user.js, the site's own checkout and fee checkout routes, Stripe's
// hosted Checkout in a browser with Stripe test cards, and the webhook Stripe test mode calls. It
// reads the outcome of a payment from the activity charges table. It refuses a live Stripe key.
//
// The cases:
//   1. a subscriber within the cooling-off is refused a fee checkout (fee-cooling-off), with the
//      time from which they can file;
//   2. an account whose only bundle came from a pass is refused (fee-needs-paid-subscription);
//   3. after the cooling-off, a fee paid with a card other than the subscription's is refunded
//      (fee-card-not-subscription);
//   4. the same fee paid with the subscription's card is recorded paid;
//   5. a second fee is refused at the subscriber cap (fee-subscriber-cap);
//   6. a dispute on a subscription payment holds the account (fee-account-held);
//   7. an early fraud warning on a subscription payment holds the account (fee-account-held).

import crypto from "node:crypto";
import fs from "node:fs";
import { register } from "node:module";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

// The behaviour helpers this script reuses import through the "@app/*" alias, which plain node
// does not know; the hook maps it onto the app directory, as it does for the video capture.
register("./lib/video/appAliasHook.js", import.meta.url);

const ACTIVITY_ID = "file-confirmation-statement";
// The subscription a company filer pays for, and the same service granted by a pass.
const SUBSCRIPTION_BUNDLE_ID = "resident-ltd";
const PASS_BUNDLE_ID = "resident-ltd-comp";

// Stripe test cards, and the fingerprint the simulator gives each.
const CARDS = {
  subscription: { number: "4242424242424242", fingerprint: "fp_ffp_visa" },
  other: { number: "5555555555554444", fingerprint: "fp_ffp_mastercard" },
  dispute: { number: "4000000000000259", fingerprint: "fp_ffp_dispute" },
  fraud: { number: "4000000000005423", fingerprint: "fp_ffp_fraud" },
};

function parseArgs(argv) {
  const args = { target: "simulator", baseUrl: null, environment: process.env.ENVIRONMENT_NAME || null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--target") args.target = argv[++index];
    else if (arg === "--base-url") args.baseUrl = argv[++index];
    else if (arg === "--env") args.environment = argv[++index];
    else throw new Error(`Unknown argument ${arg}`);
  }
  if (!["simulator", "ci"].includes(args.target)) throw new Error(`--target must be simulator or ci, not ${args.target}`);
  if (args.target === "ci") args.baseUrl ??= process.env.DIY_SUBMIT_BASE_URL || null;
  if (args.target === "ci" && !args.baseUrl) throw new Error("--target ci needs --base-url or DIY_SUBMIT_BASE_URL");
  return args;
}

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// Polls read() until accept(value) holds or the timeout passes; answers the last value read.
async function poll(read, accept, { timeoutMs, intervalMs = 2000 }) {
  const deadline = Date.now() + timeoutMs;
  let value = await read();
  while (!accept(value) && Date.now() < deadline) {
    await sleep(intervalMs);
    value = await read();
  }
  return value;
}

function subjectKey(label) {
  return `00000001:ffp-${label}-${Date.now()}`;
}

// Expires every open Checkout Session of a test user, found by the email the session was opened
// with and by each Stripe customer of that email. Answers the sessions expired.
async function expireOpenCheckoutSessions(stripe, email) {
  const sessions = new Map();
  for await (const session of stripe.checkout.sessions.list({ customer_details: { email }, status: "open", limit: 100 })) {
    sessions.set(session.id, session);
  }
  for await (const customer of stripe.customers.list({ email, limit: 100 })) {
    for await (const session of stripe.checkout.sessions.list({ customer: customer.id, status: "open", limit: 100 })) {
      sessions.set(session.id, session);
    }
  }
  for (const id of sessions.keys()) await stripe.checkout.sessions.expire(id);
  return sessions.size;
}

// ---------------------------------------------------------------------------------------------
// The simulator: the handlers in this process, a local DynamoDB and the Stripe stand-in.
// ---------------------------------------------------------------------------------------------

const SIMULATOR_SETTINGS = {
  // A cooling-off of seven seconds, so the run waits it out as a ci run waits out ci's hour.
  FILING_FEE_COOLING_OFF_HOURS: "0.002",
  FILING_FEE_SEASONED_DAYS: "90",
  FILING_FEE_CAP_PENCE_PER_SUBSCRIBER: "6135",
  FILING_FEE_CAP_PENCE_PER_ENVIRONMENT: "61350",
  FILING_FEE_CAP_WINDOW_DAYS: "30",
};

const SIMULATOR_TABLES = {
  BUNDLE_DYNAMODB_TABLE_NAME: "ffp-proof-bundles",
  SUBSCRIPTIONS_DYNAMODB_TABLE_NAME: "ffp-proof-subscriptions",
  ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME: "ffp-proof-activity-charges",
  FILING_FEES_DYNAMODB_TABLE_NAME: "ffp-proof-filing-fees",
};

const SIMULATOR_WEBHOOK_SECRET = "whsec_ffp_proof";

async function simulatorDriver() {
  const { startDynamoDB, ensureConfiguredTablesExist } = await import("../app/bin/dynamodb.js");
  const { startStripeSimulator } = await import("../app/test-support/stripeSimulator.js");

  process.env.DYNAMODB_PORT = "0";
  const dynamo = await startDynamoDB();
  const stripeState = {
    accounts: {},
    transfers: [],
    subscriptions: {},
    paymentIntents: {},
    charges: {},
    invoices: {},
    invoicePayments: [],
  };
  const stripeServer = await startStripeSimulator(0, { state: stripeState });

  Object.assign(process.env, SIMULATOR_SETTINGS, SIMULATOR_TABLES, {
    AWS_REGION: process.env.AWS_REGION || "eu-west-2",
    AWS_ACCESS_KEY_ID: "dummy",
    AWS_SECRET_ACCESS_KEY: "dummy",
    AWS_ENDPOINT_URL: dynamo.endpoint,
    AWS_ENDPOINT_URL_DYNAMODB: dynamo.endpoint,
    USER_SUB_HASH_SALT: process.env.USER_SUB_HASH_SALT || '{"current":"v1","versions":{"v1":"ffp-proof-salt"}}',
    STRIPE_SECRET_KEY: "sk_test_ffp_proof",
    STRIPE_TEST_SECRET_KEY: "sk_test_ffp_proof",
    STRIPE_WEBHOOK_SECRET: SIMULATOR_WEBHOOK_SECRET,
    STRIPE_TEST_WEBHOOK_SECRET: SIMULATOR_WEBHOOK_SECRET,
    STRIPE_API_BASE_URL: `http://127.0.0.1:${stripeServer.address().port}`,
    STRIPE_TEST_PRICE_ID_FILE_CONFIRMATION_STATEMENT: "price_ffp_proof_cs",
    OPERATOR_EMAILS: "operator@test.diyaccounting.co.uk",
  });
  delete process.env.ACTIVITY_BUS_NAME;
  await ensureConfiguredTablesExist(dynamo.endpoint);

  const Stripe = (await import("stripe")).default;
  const { initializeSalt, hashSub } = await import("../app/services/subHasher.js");
  const { makeIdToken, buildEventWithToken } = await import("../app/test-helpers/eventBuilders.js");
  const checkout = await import("../app/functions/billing/billingActivityCheckoutPost.js");
  const webhook = await import("../app/functions/billing/billingWebhookPost.js");
  const { putBundleByHashedSub } = await import("../app/data/dynamoDbBundleRepository.js");
  const { chargeByHashedSub } = await import("../app/services/activityCharges.js");
  const { loadCatalogFromRoot, getActivityPrices } = await import("../app/services/productCatalog.js");
  await initializeSalt();

  const catalog = loadCatalogFromRoot();
  const activity = catalog.activities.find((entry) => entry.id === ACTIVITY_ID);
  const feePrice = getActivityPrices(activity).find((price) => price.default) ?? getActivityPrices(activity)[0];
  const signer = new Stripe("sk_test_ffp_proof");
  let count = 0;
  const nextId = (prefix) => `${prefix}_ffp_${Date.now()}_${(count += 1)}`;

  async function sendEvent(type, object) {
    const payload = JSON.stringify({ id: nextId("evt"), object: "event", type, livemode: false, data: { object } });
    const signature = signer.webhooks.generateTestHeaderString({ payload, secret: SIMULATOR_WEBHOOK_SECRET });
    const response = await webhook.ingestHandler({ headers: { "stripe-signature": signature }, body: payload });
    if (response.statusCode !== 200) throw new Error(`The webhook answered ${response.statusCode} to ${type}: ${response.body}`);
  }

  // Every user is kept for the cleanup as soon as it is made, before any checkout it starts.
  const users = [];
  function newUser(role) {
    const sub = crypto.randomUUID();
    const email = `synthetic-ffp-proof-${role}@test.diyaccounting.co.uk`;
    const user = { role, sub, email, hashedSub: hashSub(sub), token: makeIdToken(sub, { email }) };
    users.push(user);
    return user;
  }

  function chargeObject({ card, paymentIntent }) {
    const id = nextId("ch");
    const charge = {
      id,
      payment_intent: paymentIntent,
      payment_method_details: { card: { fingerprint: CARDS[card].fingerprint } },
      outcome: { risk_level: "normal" },
      refunded: false,
      disputed: false,
    };
    stripeState.charges[id] = charge;
    return charge;
  }

  async function checkoutCall(user, body) {
    const response = await checkout.ingestHandler(buildEventWithToken(user.token, body));
    return { status: response.statusCode, body: JSON.parse(response.body || "{}") };
  }

  return {
    name: "simulator",

    async subscribe(role, { card }) {
      const user = newUser(role);
      const subscriptionId = nextId("sub");
      const customerId = nextId("cus");
      const invoiceId = nextId("in");
      const paymentIntent = nextId("pi");
      stripeState.subscriptions[subscriptionId] = {
        customer: customerId,
        default_payment_method: { id: nextId("pm"), card: { fingerprint: CARDS[card].fingerprint } },
      };
      const charge = chargeObject({ card, paymentIntent });
      stripeState.paymentIntents[paymentIntent] = { id: paymentIntent, latest_charge: charge };
      stripeState.invoices[invoiceId] = {
        id: invoiceId,
        parent: { subscription_details: { subscription: subscriptionId, metadata: { hashedSub: user.hashedSub } } },
      };
      stripeState.invoicePayments.push({ payment_intent: paymentIntent, invoice: invoiceId });
      await sendEvent("checkout.session.completed", {
        id: nextId("cs"),
        object: "checkout.session",
        mode: "subscription",
        subscription: subscriptionId,
        customer: customerId,
        customer_email: user.email,
        metadata: { hashedSub: user.hashedSub, bundleId: SUBSCRIPTION_BUNDLE_ID },
        livemode: false,
      });
      return Object.assign(user, { subscriptionId, subscriptionCharge: charge });
    },

    async passOnly(role) {
      const user = newUser(role);
      await putBundleByHashedSub(user.hashedSub, {
        bundleId: PASS_BUNDLE_ID,
        expiry: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        qualifiers: { synthetic: true },
      });
      return user;
    },

    async feeCheck(user, subject) {
      const { status, body } = await checkoutCall(user, { activityId: ACTIVITY_ID, subjectKey: subject, check: true });
      return { status, code: body.code ?? null, until: body.until ?? null };
    },

    async payFee(user, subject, { card }) {
      const opened = await checkoutCall(user, { activityId: ACTIVITY_ID, subjectKey: subject });
      if (opened.status !== 200) return { opened: opened.status, code: opened.body.code ?? null };
      const session = stripeState.checkoutSessions.findLast(
        (entry) => entry.metadata?.subjectKey === subject && entry.metadata?.hashedSub === user.hashedSub,
      );
      const paymentIntent = nextId("pi");
      const charge = chargeObject({ card, paymentIntent });
      stripeState.paymentIntents[paymentIntent] = { id: paymentIntent, latest_charge: charge };
      session.payment_intent = paymentIntent;
      session.status = "complete";
      await sendEvent("checkout.session.completed", {
        ...session,
        mode: "payment",
        amount_total: feePrice.amount,
        currency: "gbp",
        customer_details: { email: user.email },
        livemode: false,
      });
      const recorded = await chargeByHashedSub(user.hashedSub, ACTIVITY_ID, subject);
      return { opened: 200, status: recorded?.status ?? null, code: recorded?.refusedCode ?? null };
    },

    async dispute(user) {
      const charge = user.subscriptionCharge;
      await sendEvent("charge.dispute.created", {
        id: nextId("dp"),
        object: "dispute",
        charge: charge.id,
        payment_intent: charge.payment_intent,
        amount: 999,
        status: "needs_response",
      });
    },

    async earlyFraudWarning(user) {
      const charge = user.subscriptionCharge;
      await sendEvent("radar.early_fraud_warning.created", {
        id: nextId("issfr"),
        object: "radar.early_fraud_warning",
        charge: charge.id,
        payment_intent: charge.payment_intent,
        fraud_type: "made_with_stolen_card",
      });
    },

    holdTimeoutMs: 0,

    // The simulator's run needs no AWS session.
    async renewAwsAccess() {},

    users,

    async cleanup() {
      const stripe = new Stripe("sk_test_ffp_proof", { host: "127.0.0.1", port: stripeServer.address().port, protocol: "http" });
      for (const user of users) {
        if (user.subscriptionId) await stripe.subscriptions.cancel(user.subscriptionId);
        await expireOpenCheckoutSessions(stripe, user.email);
      }
      await new Promise((resolve) => stripeServer.close(resolve));
      await dynamo.stop();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// A ci set: the deployed routes and webhook, Stripe test mode, Stripe's hosted Checkout.
// ---------------------------------------------------------------------------------------------

// Each role signs in as its own durable lane user, so the run never touches another lane's data.
const CI_LANES = { subscriber: "ffpProofSubscriber", pass: "ffpProofPass", dispute: "ffpProofDispute", fraud: "ffpProofFraud" };

async function ciDriver({ baseUrl, environment }) {
  const environmentName = environment || "ci";
  const { CognitoIdentityProviderClient, InitiateAuthCommand, RespondToAuthChallengeCommand } =
    await import("@aws-sdk/client-cognito-identity-provider");
  const { CloudFormationClient, DescribeStacksCommand } = await import("@aws-sdk/client-cloudformation");
  const { TOTP, Secret } = await import("otpauth");
  const { chromium } = await import("playwright");
  const Stripe = (await import("stripe")).default;
  const { resolveStripeTestKey, cancelLaneTestSubscriptions } = await import("../behaviour-tests/helpers/stripeTestTeardown.js");
  const { fillAndSubmitStripeTestCard } = await import("./lib/video/behaviourSteps.js");
  const { initializeSalt, hashSub } = await import("../app/services/subHasher.js");
  const { chargeByHashedSub } = await import("../app/services/activityCharges.js");
  await initializeSalt();

  const stripeKey = await resolveStripeTestKey();
  if (!stripeKey || !stripeKey.startsWith("sk_test_"))
    throw new Error("The ci proof needs a Stripe test secret key, and refuses any other");
  const stripe = new Stripe(stripeKey);
  const site = (route) => new URL(route, baseUrl).href;

  const stacks = await new CloudFormationClient({}).send(new DescribeStacksCommand({ StackName: `${environmentName}-env-IdentityStack` }));
  const clientId = stacks.Stacks[0].Outputs.find((output) => output.OutputKey === "UserPoolClientId").OutputValue;
  let cognito = new CognitoIdentityProviderClient({});
  const browser = await chromium.launch();

  // The ci session's credentials last an hour and the run waits out ci's hour of cooling-off. When
  // the credentials file scripts/aws-session.sh wrote expires within 20 minutes, the run makes a new
  // one with that script, takes its keys into this process's environment (the SDK reads the
  // environment first once no profile is named, so no cached copy of the file is used), and makes
  // its AWS clients again. Credentials that came from anywhere else are left as they are.
  const { resetDynamoDbDocClient } = await import("../app/lib/dynamoDbClient.js");
  const credentialsFile = process.env.AWS_SHARED_CREDENTIALS_FILE;
  const sessionProfile = process.env.AWS_PROFILE;
  const profileFields = () => {
    if (!credentialsFile || !sessionProfile || !fs.existsSync(credentialsFile)) return null;
    const fields = {};
    let inProfile = false;
    for (const line of fs.readFileSync(credentialsFile, "utf8").split("\n")) {
      const section = /^\s*\[(.+)\]\s*$/.exec(line);
      if (section) inProfile = section[1] === sessionProfile;
      else if (inProfile && line.includes("=")) fields[line.slice(0, line.indexOf("=")).trim()] = line.slice(line.indexOf("=") + 1).trim();
    }
    return fields.expiration ? fields : null;
  };
  async function renewAwsAccess() {
    const current = profileFields();
    if (!current || Date.parse(current.expiration) - Date.now() > 20 * 60 * 1000) return;
    console.log(`Renewing the ci AWS session, which expires at ${current.expiration}`);
    try {
      execFileSync("bash", ["scripts/aws-session.sh", "--out", credentialsFile], { stdio: ["ignore", "ignore", "inherit"] });
    } catch (error) {
      throw new Error(`The ci AWS session could not be renewed with scripts/aws-session.sh: ${error.message}`);
    }
    const renewed = profileFields();
    if (!renewed || !(Date.parse(renewed.expiration) > Date.now() + 20 * 60 * 1000) || !renewed.aws_access_key_id) {
      throw new Error(`scripts/aws-session.sh wrote no unexpired [${sessionProfile}] profile to ${credentialsFile}`);
    }
    process.env.AWS_ACCESS_KEY_ID = renewed.aws_access_key_id;
    process.env.AWS_SECRET_ACCESS_KEY = renewed.aws_secret_access_key;
    process.env.AWS_SESSION_TOKEN = renewed.aws_session_token;
    delete process.env.AWS_PROFILE;
    cognito = new CognitoIdentityProviderClient({});
    resetDynamoDbDocClient();
    console.log(`The ci AWS session is renewed until ${renewed.expiration}`);
  }
  const screenshotPath = "target/ffp-proof/screenshots";

  // Every user is kept for the cleanup as soon as it is made, before any checkout it starts.
  const users = [];

  // A Cognito ID token lives an hour, and a run waits out ci's hour of cooling-off, so each
  // request takes a token refreshed from the sign-in's refresh token when it has five minutes left.
  const expiresAt = (idToken) => JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8")).exp * 1000;
  async function tokenFor(user) {
    if (expiresAt(user.token) - Date.now() > 5 * 60 * 1000) return user.token;
    const refreshed = await cognito.send(
      new InitiateAuthCommand({ ClientId: clientId, AuthFlow: "REFRESH_TOKEN_AUTH", AuthParameters: { REFRESH_TOKEN: user.refreshToken } }),
    );
    user.token = refreshed.AuthenticationResult.IdToken;
    return user.token;
  }

  async function laneUser(role) {
    const lane = CI_LANES[role];
    const outputPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ffp-proof-")), "credentials");
    execFileSync("node", ["scripts/ensure-cognito-test-user.js", environmentName, lane], {
      stdio: ["ignore", "ignore", "inherit"],
      env: { ...process.env, GITHUB_OUTPUT: outputPath },
    });
    const fields = Object.fromEntries(
      fs
        .readFileSync(outputPath, "utf8")
        .trim()
        .split("\n")
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
    );
    fs.rmSync(path.dirname(outputPath), { recursive: true, force: true });
    const email = fields["test-auth-username"];
    const started = await cognito.send(
      new InitiateAuthCommand({
        ClientId: clientId,
        AuthFlow: "USER_PASSWORD_AUTH",
        AuthParameters: { USERNAME: email, PASSWORD: fields["test-auth-password"] },
      }),
    );
    let result = started.AuthenticationResult;
    if (!result) {
      const code = new TOTP({ secret: Secret.fromBase32(fields["test-auth-totp-secret"]) }).generate();
      result = (
        await cognito.send(
          new RespondToAuthChallengeCommand({
            ClientId: clientId,
            ChallengeName: started.ChallengeName,
            Session: started.Session,
            ChallengeResponses: { USERNAME: email, SOFTWARE_TOKEN_MFA_CODE: code },
          }),
        )
      ).AuthenticationResult;
    }
    const sub = JSON.parse(Buffer.from(result.IdToken.split(".")[1], "base64url").toString("utf8")).sub;
    const user = { role, lane, email, sub, hashedSub: hashSub(sub), token: result.IdToken, refreshToken: result.RefreshToken };
    users.push(user);
    return user;
  }

  async function api(user, route, body) {
    const response = await fetch(site(route), {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${await tokenFor(user)}` },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  }

  // Pays a Stripe hosted Checkout page with a test card through the behaviour tests' own card
  // filler, answers the test authentication when Stripe asks for it, and waits for the return to
  // the site.
  async function payOnCheckout(checkoutUrl, card) {
    const page = await browser.newPage();
    try {
      await page.goto(checkoutUrl, { waitUntil: "domcontentloaded" });
      await fillAndSubmitStripeTestCard(page, screenshotPath, { cardNumber: CARDS[card].number });
      const returned = page.waitForURL((url) => url.href.startsWith(baseUrl), { timeout: 90_000 });
      const authentication = (async () => {
        const deadline = Date.now() + 30_000;
        while (Date.now() < deadline) {
          for (const frame of page.frames()) {
            const button = frame.locator("#test-source-authorize-3ds, button:has-text('Complete')");
            if ((await button.count().catch(() => 0)) > 0) {
              await button.first().click();
              return;
            }
          }
          await page.waitForTimeout(500);
        }
      })();
      await Promise.race([returned, authentication.then(() => returned)]);
    } finally {
      await page.close();
    }
  }

  async function holdingBundle(user) {
    const { getBundlesByHashedSub } = await import("../app/data/dynamoDbBundleRepository.js");
    return poll(async () => (await getBundlesByHashedSub(user.hashedSub)).find((bundle) => bundle.stripeSubscriptionId), Boolean, {
      timeoutMs: 120_000,
    });
  }

  return {
    name: "ci",

    async subscribe(role, { card }) {
      const user = await laneUser(role);
      await cancelLaneTestSubscriptions({ email: user.email, secretKey: stripeKey, stripe, log: () => {} });
      const opened = await api(user, "api/v1/billing/checkout", { bundleId: SUBSCRIPTION_BUNDLE_ID });
      if (!opened.body.checkoutUrl)
        throw new Error(`The subscription checkout did not open: ${opened.status} ${JSON.stringify(opened.body)}`);
      await payOnCheckout(opened.body.checkoutUrl, card);
      const bundle = await holdingBundle(user);
      if (!bundle) throw new Error(`No subscription bundle reached ${role}'s account after the checkout`);
      return Object.assign(user, { subscriptionId: bundle.stripeSubscriptionId });
    },

    async passOnly(role) {
      return laneUser(role);
    },

    async feeCheck(user, subject) {
      const { status, body } = await api(user, "api/v1/billing/activity-checkout", {
        activityId: ACTIVITY_ID,
        subjectKey: subject,
        check: true,
      });
      return { status, code: body.code ?? null, until: body.until ?? null };
    },

    async payFee(user, subject, { card }) {
      const opened = await api(user, "api/v1/billing/activity-checkout", { activityId: ACTIVITY_ID, subjectKey: subject });
      if (opened.status !== 200) return { opened: opened.status, code: opened.body.code ?? null };
      await payOnCheckout(opened.body.checkoutUrl, card);
      const recorded = await poll(() => chargeByHashedSub(user.hashedSub, ACTIVITY_ID, subject), Boolean, { timeoutMs: 120_000 });
      return { opened: 200, status: recorded?.status ?? null, code: recorded?.refusedCode ?? null };
    },

    renewAwsAccess,

    // Test card 4000000000000259 is disputed by Stripe as soon as it is paid.
    async dispute() {},

    // Test card 4000000000005423 gets an early fraud warning from Stripe after it is paid.
    async earlyFraudWarning() {},

    holdTimeoutMs: 15 * 60 * 1000,

    users,

    async cleanup() {
      for (const user of users) {
        await cancelLaneTestSubscriptions({ email: user.email, secretKey: stripeKey, stripe });
        await expireOpenCheckoutSessions(stripe, user.email);
      }
      await browser.close();
      for (const user of users) {
        execFileSync("node", ["scripts/delete-user-data.js", environmentName, "--user-sub", user.sub, "--confirm", "--test-user-purge"], {
          stdio: "inherit",
        });
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The cases.
// ---------------------------------------------------------------------------------------------

async function runCases(driver) {
  const results = [];

  async function step(name, run) {
    try {
      const { pass, got } = await run();
      results.push(pass);
      console.log(`${pass ? "PASS" : "FAIL"} ${name} (got ${got})`);
    } catch (error) {
      results.push(false);
      console.log(`FAIL ${name} (error: ${error.message})`);
    }
  }

  const holdOf = async (user) =>
    poll(
      () => driver.feeCheck(user, subjectKey("held")),
      (answer) => answer.code === "fee-account-held",
      { timeoutMs: driver.holdTimeoutMs, intervalMs: 10_000 },
    );

  try {
    const subscriber = await driver.subscribe("subscriber", { card: "subscription" });
    const passOnly = await driver.passOnly("pass");

    let coolingOffUntil = null;
    await step("a subscriber within the cooling-off is refused a fee checkout, with the time from which they can file", async () => {
      const answer = await driver.feeCheck(subscriber, subjectKey("cooling-off"));
      coolingOffUntil = answer.until;
      return {
        pass: answer.status === 403 && answer.code === "fee-cooling-off" && Number.isFinite(Date.parse(answer.until)),
        got: `${answer.status} ${answer.code} until ${answer.until}`,
      };
    });

    await step("an account whose only bundle came from a pass is refused a fee checkout", async () => {
      const answer = await driver.feeCheck(passOnly, subjectKey("pass-only"));
      return { pass: answer.status === 403 && answer.code === "fee-needs-paid-subscription", got: `${answer.status} ${answer.code}` };
    });

    if (coolingOffUntil) {
      const waitMs = Date.parse(coolingOffUntil) - Date.now() + 2000;
      if (waitMs > 0) {
        console.log(`Waiting ${Math.ceil(waitMs / 1000)} seconds for the cooling-off to end at ${coolingOffUntil}`);
        await sleep(waitMs);
      }
    }
    await driver.renewAwsAccess();

    const firstFee = subjectKey("first-fee");
    await step("after the cooling-off, a fee paid with a card other than the subscription's is refunded", async () => {
      const answer = await driver.payFee(subscriber, firstFee, { card: "other" });
      return {
        pass: answer.status === "refunded" && answer.code === "fee-card-not-subscription",
        got: `checkout ${answer.opened}, charge ${answer.status} ${answer.code}`,
      };
    });

    await step("the same fee paid with the subscription's card is recorded paid", async () => {
      const answer = await driver.payFee(subscriber, firstFee, { card: "subscription" });
      return { pass: answer.status === "paid" && !answer.code, got: `checkout ${answer.opened}, charge ${answer.status} ${answer.code}` };
    });

    await step("a second fee is refused at the subscriber cap", async () => {
      const answer = await driver.feeCheck(subscriber, subjectKey("second-fee"));
      return { pass: answer.status === 403 && answer.code === "fee-subscriber-cap", got: `${answer.status} ${answer.code}` };
    });

    await step("a dispute on a subscription payment holds the account", async () => {
      await driver.renewAwsAccess();
      const disputer = await driver.subscribe("dispute", { card: "dispute" });
      await driver.dispute(disputer);
      const answer = await holdOf(disputer);
      return { pass: answer.status === 403 && answer.code === "fee-account-held", got: `${answer.status} ${answer.code}` };
    });

    await step("an early fraud warning on a subscription payment holds the account", async () => {
      await driver.renewAwsAccess();
      const warned = await driver.subscribe("fraud", { card: "fraud" });
      await driver.earlyFraudWarning(warned);
      const answer = await holdOf(warned);
      return { pass: answer.status === 403 && answer.code === "fee-account-held", got: `${answer.status} ${answer.code}` };
    });
  } catch (error) {
    results.push(false);
    console.log(`FAIL setting up the proof (error: ${error.message})`);
  } finally {
    try {
      await driver.cleanup();
      console.log(`Cleaned up ${driver.users.length} test users and their Stripe test objects`);
    } catch (error) {
      results.push(false);
      console.log(`FAIL cleaning up (error: ${error.message})`);
    }
  }
  return results;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const driver = args.target === "ci" ? await ciDriver(args) : await simulatorDriver();
  console.log(`Filing fee protection proof on ${driver.name}${args.baseUrl ? ` at ${args.baseUrl}` : ""}`);
  const results = await runCases(driver);
  const passed = results.filter(Boolean).length;
  console.log(`${passed} of ${results.length} cases passed`);
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((error) => {
  console.error(`The proof could not run: ${error.message}`);
  process.exit(1);
});
