#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/fee-hold-lift.mjs
//
// Lifts one hold from an account: the operator's step after a dispute the customer won, or an early
// fraud warning, once they have looked into it. Deletes that one hold item from the account's
// partition of the activity charges table and publishes account-hold-cleared. A hold that is not
// there is refused by name, with the account's holds listed.
//
// Usage, from the operator's SSO session for the environment's account:
//   AWS_PROFILE=diya-submit-ci node scripts/fee-hold-lift.mjs --env ci --hashed-sub <hash> --id <dispute, warning or charge id>

import { fileURLToPath } from "node:url";

const ENVIRONMENTS = ["ci", "prod"];

/**
 * @param {string[]} argv - the arguments after the script's path
 * @returns {{env: string, hashedSub: string, holdId: string}}
 */
export function parseArgs(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]];
    if (!["--env", "--hashed-sub", "--id"].includes(flag) || value === undefined || value.startsWith("--")) {
      throw new Error(`Unexpected argument ${flag}. Usage: --env <ci|prod> --hashed-sub <hash> --id <hold id>`);
    }
    values[flag.slice(2)] = value;
  }
  if (!ENVIRONMENTS.includes(values.env)) throw new Error("--env must be ci or prod");
  if (!values["hashed-sub"]) throw new Error("--hashed-sub is required");
  if (!values.id) throw new Error("--id is required");
  return { env: values.env, hashedSub: values["hashed-sub"], holdId: values.id };
}

/** The environment's table and activity bus, as the stacks name them. */
export function environmentResources(env) {
  return { ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME: `${env}-env-activity-charges`, ACTIVITY_BUS_NAME: `${env}-env-activity-bus` };
}

/**
 * Lifts the hold: the account's holds are read, the named one is deleted and account-hold-cleared
 * is published. Refuses a hold the account does not have.
 * @param {{env: string, hashedSub: string, holdId: string}} args
 * @param {{readHolds: Function, clearAccountHold: Function}} charges - activityCharges.js
 * @returns {Promise<object>} the hold that was lifted
 */
export async function liftHold({ hashedSub, holdId }, { readHolds, clearAccountHold }) {
  const holds = await readHolds(hashedSub);
  const hold = holds.find((item) => item.holdId === holdId);
  if (!hold) {
    const held = holds.map((item) => `${item.holdId} (${item.reason})`).join(", ") || "none";
    throw new Error(`The account has no hold ${holdId}. Its holds: ${held}`);
  }
  await clearAccountHold({ hashedSub, holdId, reason: `lifted by the operator (was ${hold.reason})`, actor: "operator" });
  return hold;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  Object.assign(process.env, environmentResources(args.env));
  process.env.AWS_REGION ??= "eu-west-2";
  const charges = await import("../app/services/activityCharges.js");
  const hold = await liftHold(args, charges);
  console.log(`Lifted hold ${args.holdId} (${hold.reason}, held ${hold.heldAt}) from ${args.hashedSub} in ${args.env}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
