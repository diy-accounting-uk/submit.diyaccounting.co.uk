// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/bin/simulatorCommissionRoutes.js
//
// Routes for the simulator lane only. They stand in for the Stripe side of a referral and for the daily
// schedule: a paid invoice, a refund, a cancel, the release run at a chosen clock and the credit that reaches a
// referrer's balance. One action builds an affiliate with referrals in each state of the ledger. The lane's
// server registers them only when ENVIRONMENT_NAME is "simulator".

import { createLogger } from "../lib/logger.js";
import { getDynamoDbDocClient, getResourceName } from "../lib/dynamoDbClient.js";
import { hashSub, initializeSalt } from "../services/subHasher.js";
import { accrueCommission, reverseCommissionForCharge } from "../services/commissionLedger.js";
import { releaseCommissions } from "../functions/account/commissionRelease.js";
import {
  loadCatalogFromRoot,
  getCatalogBundleById,
  getBundlePriceForInterval,
  loadPassTypesFromRoot,
  getPassTypeById,
} from "../services/productCatalog.js";
import { createPass } from "../services/passService.js";
import { addRedemption, putAffiliate, putPassFigures, putReferralClaim, redeemPass } from "../data/dynamoDbPassRepository.js";
import { commissionPk, markLinePaid, queryLinesByReferrer } from "../data/dynamoDbCommissionRepository.js";
import { getSubscription, putSubscription, updateSubscription } from "../data/dynamoDbSubscriptionRepository.js";
import { emulateTransactions } from "../test-support/dynaliteTransactions.js";

const logger = createLogger({ source: "app/bin/simulatorCommissionRoutes.js" });

const DIGITAL_PASS = "digital-pass";
const DAY_MS = 24 * 60 * 60 * 1000;
const INTERVAL_MONTHS = { month: 1, year: 12 };
const seconds = (ms) => ms / 1000;

// Stripe's standard UK card rate: 1.5% of the price and 20p.
const stripeFeePence = (pricePence) => Math.round(pricePence * 0.015) + 20;

function pricePenceOf(bundleId, interval) {
  const price = getBundlePriceForInterval(getCatalogBundleById(loadCatalogFromRoot(), bundleId), interval);
  if (!price) throw new Error(`No ${interval} price in the catalogue for ${bundleId}`);
  return price.amount;
}

/** The same day of the month, the given number of months later (earlier when negative), at midnight UTC. */
function monthsAfter(isoDay, months) {
  const day = new Date(isoDay);
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + months, day.getUTCDate()));
}

const subscriptionIdOf = (redeemerHash) => `sim_commission_sub_${redeemerHash.slice(0, 16)}`;
const invoiceSuffixOf = (redeemerHash, periodStart) => `${redeemerHash.slice(0, 16)}_${periodStart}`;
const chargeIdOf = (redeemerHash, periodStart) => `ch_sim_${invoiceSuffixOf(redeemerHash, periodStart)}`;
const chargedAtOf = (periodStart) => new Date(periodStart).getTime() + 3600 * 1000;

function invoiceFor({ redeemerHash, bundleId, interval, periodStart, cardFingerprint }) {
  const amount = pricePenceOf(bundleId, interval);
  const fee = stripeFeePence(amount);
  const periodEnd = monthsAfter(periodStart, INTERVAL_MONTHS[interval]);
  return {
    id: `in_sim_${invoiceSuffixOf(redeemerHash, periodStart)}`,
    livemode: true,
    // Stripe makes the customer at the first payment. A charge can be dated before the referral that this lane made
    // today, and a customer older than their referral earns nothing.
    customer: {
      id: `cus_sim_${redeemerHash.slice(0, 16)}`,
      created: Math.max(Math.ceil(Date.now() / 1000), seconds(chargedAtOf(periodStart))),
    },
    charge: {
      id: chargeIdOf(redeemerHash, periodStart),
      amount,
      created: seconds(chargedAtOf(periodStart)),
      refunded: false,
      amount_refunded: 0,
      disputed: false,
      payment_method_details: { card: { fingerprint: cardFingerprint } },
      balance_transaction: { net: amount - fee, fee, currency: "gbp" },
    },
    lines: {
      data: [{ type: "subscription", period: { start: seconds(new Date(periodStart).getTime()), end: seconds(periodEnd.getTime()) } }],
    },
  };
}

async function linesOf({ redeemerSub, referrerSub }) {
  const redeemerHash = redeemerSub ? hashSub(redeemerSub) : null;
  const referrerHash = referrerSub ? hashSub(referrerSub) : null;
  const { docClient, module } = await getDynamoDbDocClient();
  const lines = [];
  let startKey;
  do {
    const page = await docClient.send(
      new module.ScanCommand({ TableName: getResourceName("COMMISSIONS_DYNAMODB_TABLE_NAME"), ExclusiveStartKey: startKey }),
    );
    lines.push(...(page.Items ?? []).filter((item) => item.sk.startsWith("line#") && item.state));
    startKey = page.LastEvaluatedKey;
  } while (startKey);
  return lines
    .filter((line) => !redeemerHash || line.redeemerHash === redeemerHash)
    .filter((line) => !referrerHash || line.pk === commissionPk(referrerHash))
    .map((line) => ({
      referrerHash: line.pk.slice("commission#".length),
      redeemerHash: line.redeemerHash,
      invoiceId: line.invoiceId,
      tier: line.tier,
      form: line.form,
      state: line.state,
      netPence: line.netPence,
      rateBps: line.rateBps,
      amountPence: line.amountPence,
      holdReasons: line.holdReasons ?? [],
      reversalReason: line.reversalReason ?? null,
      releaseAt: line.releaseAt,
    }))
    .sort((a, b) => a.invoiceId.localeCompare(b.invoiceId));
}

// A cash line is held for 120 days and a digital pass is open for 90, so the affiliate's older referrals came from
// passes that have since expired. Their redemptions remain, and the pass open on the day carries the newest ones.
const REFERRED_AS_CUSTOMER = { name: "referral-1", bundleId: "resident-vat", interval: "month", paidMonthsAgo: [12, 11, 10] };
const AFFILIATE_APPROVED_MONTHS_AGO = 9;
const REFERRED_BY_AN_EXPIRED_PASS = { name: "referral-2", bundleId: "resident-pro", interval: "month", paidMonthsAgo: [8, 7, 6] };
const REFERRED_BY_THE_OPEN_PASS = [
  { name: "referral-3", bundleId: "resident-pro", interval: "month", paidMonthsAgo: [2, 1, 0] },
  { name: "referral-4", bundleId: "resident-ltd", interval: "year", paidMonthsAgo: [1] },
  { name: "referral-5", bundleId: "resident-vat", interval: "month", paidMonthsAgo: [1, 0] },
];
const OPEN_PASS_DAYS = 70;

const ACTIONS = {
  // The referrer's affiliate item, as the operator's approval would write it.
  async affiliate({ referrerSub, tier, state }) {
    await putAffiliate({ referrerHash: hashSub(referrerSub), tier, state, now: new Date().toISOString() });
    return {};
  },

  // The redeemer pays the catalogue's price for the bundle from the given day: the record the webhook would hold,
  // then the accrual.
  async invoicePaid({ redeemerSub, bundleId, interval, periodStart, cardFingerprint = `fp_${hashSub(redeemerSub).slice(0, 12)}` }) {
    const redeemerHash = hashSub(redeemerSub);
    const subscriptionId = subscriptionIdOf(redeemerHash);
    const subRecord = {
      pk: `stripe#${subscriptionId}`,
      hashedSub: redeemerHash,
      bundleId,
      status: "active",
      actor: "customer",
    };
    if (!(await getSubscription(subRecord.pk))) await putSubscription(subRecord);
    const invoice = invoiceFor({ redeemerHash, bundleId, interval, periodStart, cardFingerprint });
    const stripe = { invoices: { retrieve: async () => invoice } };
    const result = await accrueCommission({
      invoice,
      subscriptionId,
      subRecord,
      stripe,
      nowIso: new Date(chargedAtOf(periodStart)).toISOString(),
    });
    return { result };
  },

  async refund({ redeemerSub, periodStart }) {
    const chargeId = chargeIdOf(hashSub(redeemerSub), periodStart);
    return { result: await reverseCommissionForCharge(chargeId, "refund", { nowIso: new Date().toISOString() }) };
  },

  async cancel({ redeemerSub, canceledAt }) {
    await updateSubscription(`stripe#${subscriptionIdOf(hashSub(redeemerSub))}`, { status: "canceled", canceledAt });
    return {};
  },

  async release({ asOf }) {
    return { summary: await releaseCommissions(new Date(asOf)) };
  },

  // The referrer's payable credit reaches their Stripe balance, as the monthly credit payout would move it.
  async creditPaid({ referrerSub, paidAt }) {
    const lines = await queryLinesByReferrer(hashSub(referrerSub));
    const payable = lines.filter((line) => line.state === "payable" && line.form === "credit");
    for (const line of payable) {
      await markLinePaid(line, { now: paidAt, fields: { balanceTransactionId: `cbtxn_sim_${line.invoiceId}` } });
    }
    return { paid: payable.length };
  },

  // An affiliate who first referred as a customer, for credit, then was approved, for cash. The lines come from the
  // ledger's own accrual and release, as they stand on asOf. Answers the code of the affiliate's open pass.
  async affiliateWithReferrals({ referrerSub, asOf }) {
    const referrerHash = hashSub(referrerSub);
    const today = asOf.slice(0, 10);
    // Every month has a day 28, so a payment falls on the same day of each month.
    const payDay = `${today.slice(0, 8)}${String(Math.min(Number(today.slice(8)), 28)).padStart(2, "0")}`;
    const monthsAgo = (months) => monthsAfter(payDay, -months).toISOString().slice(0, 10);
    const dayBefore = (isoDay) => new Date(new Date(isoDay).getTime() - DAY_MS).toISOString();
    const redeemedAtOf = ({ paidMonthsAgo }) => dayBefore(monthsAgo(paidMonthsAgo[0]));

    const refer = async (referral, code) => {
      const { name, bundleId, interval, paidMonthsAgo } = referral;
      const redeemerSub = `${referrerSub}-${name}`;
      const hashedSub = hashSub(redeemerSub);
      const redeemedAt = redeemedAtOf(referral);
      if (!(await putReferralClaim(hashedSub, code, redeemedAt))) throw new Error(`${name} has already been referred`);
      await addRedemption({ code, hashedSub, issuedBy: referrerHash, passTypeId: DIGITAL_PASS, redeemedAt, limit: 1 });
      for (const months of paidMonthsAgo) {
        await ACTIONS.invoicePaid({ redeemerSub, bundleId, interval, periodStart: monthsAgo(months) });
      }
    };

    await refer(REFERRED_AS_CUSTOMER, `${referrerHash.slice(0, 16)}-expired-1`);
    await putAffiliate({
      referrerHash,
      tier: "creator",
      state: "approved",
      now: monthsAfter(payDay, -AFFILIATE_APPROVED_MONTHS_AGO).toISOString(),
    });
    await refer(REFERRED_BY_AN_EXPIRED_PASS, `${referrerHash.slice(0, 16)}-expired-2`);

    const passType = getPassTypeById(loadPassTypesFromRoot(), DIGITAL_PASS);
    const { code } = await createPass({
      passTypeId: DIGITAL_PASS,
      bundleId: passType.bundleId,
      validFrom: new Date(new Date(today).getTime() - OPEN_PASS_DAYS * DAY_MS).toISOString(),
      validityPeriod: passType.defaultValidityPeriod,
      maxUses: null,
      reviewLimit: passType.reviewLimit,
      issuedBy: referrerHash,
      createdBy: "user",
      actor: "customer",
    });
    for (const referral of REFERRED_BY_THE_OPEN_PASS) {
      if (!(await redeemPass(code, redeemedAtOf(referral)))) throw new Error(`The pass is not open for ${referral.name}`);
      await refer(referral, code);
    }

    await releaseCommissions(new Date(asOf));
    await ACTIONS.creditPaid({ referrerSub, paidAt: asOf });

    const accounts = REFERRED_BY_THE_OPEN_PASS.length;
    await putPassFigures({
      code,
      uses: accounts,
      newAccounts: accounts,
      filed: accounts,
      subscribers: accounts,
      paidCharges: REFERRED_BY_THE_OPEN_PASS.reduce((total, { paidMonthsAgo }) => total + paidMonthsAgo.length, 0),
      lastUsed: REFERRED_BY_THE_OPEN_PASS.map(redeemedAtOf).sort().at(-1),
      computedAt: asOf,
    });
    return { code };
  },
};

export function registerSimulatorCommissionRoutes(app) {
  const ready = Promise.all([emulateTransactions(), initializeSalt()]);

  app.post("/api/v1/simulator/commission", async (req, res) => {
    const action = ACTIONS[req.body?.action];
    if (!action) {
      res.status(400).json({ message: `Unknown action: ${req.body?.action}` });
      return;
    }
    try {
      await ready;
      const outcome = await action(req.body);
      res.json({ ...outcome, lines: await linesOf(req.body) });
    } catch (error) {
      logger.error({ message: "Simulator commission action failed", action: req.body.action, error: error.message });
      res.status(500).json({ message: error.message });
    }
  });

  logger.info({ message: "Simulator commission routes registered" });
}
