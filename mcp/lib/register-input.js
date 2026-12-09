// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// register-input.js -- the register book builder's input from DIY Accounting Submit's Companies
// House reads, kept to the fields the builder takes.

const pick = (object, names) =>
  Object.fromEntries(names.filter((name) => object?.[name] !== undefined && object[name] !== null).map((name) => [name, object[name]]));

/**
 * The builder's input from the register reads: the profile and officer fields it takes, the
 * statement of capital and the holders' names only, never a date of birth, a nationality or an
 * address of a person.
 * @param {{profile: Object, officers?: Object[]}} register - the public register read's answer
 * @param {Object|null} filingData - the confirmation statement data read's answer
 */
export function registerInput(register, filingData) {
  const input = {
    profile: {
      ...pick(register.profile, [
        "companyNumber",
        "companyName",
        "dateOfCreation",
        "accountsNextPeriodStart",
        "accountsNextPeriodEnd",
        "accountsLastPeriodEnd",
      ]),
      registeredOffice: pick(register.profile?.registeredOffice, [
        "addressLine1",
        "addressLine2",
        "addressLine3",
        "cityOrTown",
        "postalCode",
      ]),
    },
    officers: (register.officers ?? []).map((officer) => pick(officer, ["name", "officerRole", "appointedOn", "resignedOn"])),
  };
  const statement = filingData?.statementOfCapital;
  if (statement) {
    input.capital = {
      ...pick(statement, ["shareCurrency", "totalAggregateNominalValue"]),
      shares: (statement.shares ?? []).map((share) => pick(share, ["shareClass", "numShares", "aggregateNominalValue"])),
    };
    input.shareholdings = (filingData.shareholdings ?? []).map((holding) => ({
      ...pick(holding, ["shareClass", "numberHeld"]),
      shareholders: (holding.shareholders ?? []).map((holder) => pick(holder, ["forename", "surname", "amalgamatedName"])),
    }));
    if (filingData.madeUpDate) input.capitalDate = filingData.madeUpDate;
  }
  return input;
}
