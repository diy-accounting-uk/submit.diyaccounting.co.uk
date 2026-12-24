// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/operatorSnapshot/integrationCharts.js
// The API request and API duration charts, over the integration call views.

import {
  integrationApiGroupIds,
  integrationApiGroupSql,
  integrationApiGroupLabel,
  integrationApiGroupOf,
} from "../integrationApiGroups.js";
import { hourlyWindowFilter, dailyWindowFilter, CALL_CLASSES } from "./chartSql.js";
import { actorClassSql } from "./dataSection.js";

// Long-form rows from the integration call views. The call views have a row for each api and
// status, so a figure that does not add (an average) is written as a weighted aggregate in
// `valueExpression`. Daily rows read v_integration_calls_daily; hourly rows read the hourly view.
function integrationLongFormSql({ hourly, componentExpression, valueExpression, where }) {
  const view = hourly ? "v_integration_calls_hourly" : "v_integration_calls_daily";
  const window = hourly ? hourlyWindowFilter("hour") : dailyWindowFilter("day");
  const conditions = [window, ...(where ? [where] : [])].join(" AND ");
  const timeExpression = hourly ? "date_format(hour, '%Y-%m-%dT%H:00:00Z')" : "cast(day AS varchar)";
  return (
    `SELECT ${timeExpression} AS day, ${componentExpression} AS component, cast(${valueExpression} AS double) AS value\n` +
    `FROM   ${view}\nWHERE  ${conditions}\nGROUP  BY 1, 2`
  );
}

const CALL_CLASS_PHRASES = {
  customer: "Only calls made for a signed-in customer.",
  test: "Only calls made for a test user.",
  synthetic: "Only calls made by a probe.",
  other: "Only calls made by an operator or a scheduled job.",
  unknown: "Only calls recorded with no actor.",
};

const CALL_CLASS_COMPONENT = `'@' || ${actorClassSql("actor")}`;

const INTEGRATION_ORG_LABELS = { "hmrc": "HMRC", "companies-house": "Companies House", "stripe": "Stripe" };

// The status class of a call: its first digit and "xx", or "failed" for a call with no response.
const INTEGRATION_STATUS_CLASS = "CASE WHEN status IS NULL THEN 'failed' ELSE cast(status / 100 AS varchar) || 'xx' END";

const integrationRequestsMode = ({ id, label, org }) => {
  const orgFilter = org ? " AND org = '" + org + "'" : "";
  const query = {
    componentExpression: (org ? "status_label" : "org || ' ' || " + INTEGRATION_STATUS_CLASS) + " || " + CALL_CLASS_COMPONENT,
    valueExpression: "sum(calls)",
    where: "target = 'live'" + orgFilter,
  };
  const orgName = (component) => INTEGRATION_ORG_LABELS[component.split(" ")[0]] ?? component;
  const orgOrder = Object.keys(INTEGRATION_ORG_LABELS);
  // Lines sit in organisation order and then status order, so a line keeps its colour in every range.
  const orderOf = (component) => {
    const [first, ...rest] = component.split(" ");
    const position = orgOrder.indexOf(first);
    return position < 0 ? component : `${position} ${rest.join(" ")}`;
  };
  return {
    id,
    label,
    total: "All requests",
    totalDescription: org
      ? `Live calls to ${INTEGRATION_ORG_LABELS[org]} of every status added together.`
      : "Live calls to every organisation added together.",
    classes: CALL_CLASSES,
    classPhrases: CALL_CLASS_PHRASES,
    ...(org ? {} : { maxComponents: 8, neverFolded: ["hmrc 2xx", "companies-house 2xx"] }),
    orderOf: org ? (component) => component : orderOf,
    labelOf: (component) => (org ? component : `${orgName(component)} ${component.split(" ").slice(1).join(" ")}`),
    descriptionOf: (component) =>
      org
        ? `Live calls to ${INTEGRATION_ORG_LABELS[org]} that ended with ${component}.`
        : `Live calls to ${orgName(component)} that ended with ${component.split(" ").slice(1).join(" ")}.`,
    sql: integrationLongFormSql({ hourly: false, ...query }),
    hourlySql: integrationLongFormSql({ hourly: true, ...query }),
  };
};

// The status class rides after the first space of a component, so a line keeps its group or
// source and its status class apart.
const splitComponent = (component) => {
  const space = component.indexOf(" ");
  return space < 0 ? [component, ""] : [component.slice(0, space), component.slice(space + 1)];
};

// One line per API group of an organisation and status class, by the class of the caller.
const integrationGroupsMode = ({ org }) => {
  const groups = [...integrationApiGroupIds(org), "other"];
  const query = {
    componentExpression: `${integrationApiGroupSql(org)} || ' ' || ${INTEGRATION_STATUS_CLASS} || ${CALL_CLASS_COMPONENT}`,
    valueExpression: "sum(calls)",
    where: `target = 'live' AND org = '${org}'`,
  };
  return {
    id: `${org}-groups`,
    label: `${INTEGRATION_ORG_LABELS[org]} by group`,
    total: "All requests",
    totalDescription: `Live calls to ${INTEGRATION_ORG_LABELS[org]} of every group and status added together.`,
    classes: CALL_CLASSES,
    classPhrases: CALL_CLASS_PHRASES,
    orderOf: (component) => {
      const [group, status] = splitComponent(component);
      return `${groups.indexOf(group)} ${status}`;
    },
    labelOf: (component) => {
      const [group, status] = splitComponent(component);
      return `${integrationApiGroupLabel(group)} ${status}`;
    },
    descriptionOf: (component) => {
      const [group, status] = splitComponent(component);
      return `Live calls to ${INTEGRATION_ORG_LABELS[org]}'s ${integrationApiGroupLabel(group)} APIs that ended with ${status}.`;
    },
    sql: integrationLongFormSql({ hourly: false, ...query }),
    hourlySql: integrationLongFormSql({ hourly: true, ...query }),
  };
};

// One line per API of an organisation and status class, named with its group, by the class of the
// caller. The status class comes first in the component, since an API holds spaces.
const integrationApisMode = ({ org }) => {
  const groups = [...integrationApiGroupIds(org), "other"];
  const query = {
    componentExpression: `${INTEGRATION_STATUS_CLASS} || ' ' || api || ${CALL_CLASS_COMPONENT}`,
    valueExpression: "sum(calls)",
    where: `target = 'live' AND org = '${org}'`,
  };
  const groupOf = (api) => integrationApiGroupOf({ org, api });
  return {
    id: `${org}-apis`,
    label: `${INTEGRATION_ORG_LABELS[org]} by API`,
    total: "All requests",
    totalDescription: `Live calls to ${INTEGRATION_ORG_LABELS[org]} of every API and status added together.`,
    classes: CALL_CLASSES,
    classPhrases: CALL_CLASS_PHRASES,
    maxComponents: 10,
    orderOf: (component) => {
      const [status, api] = splitComponent(component);
      return `${groups.indexOf(groupOf(api))} ${api} ${status}`;
    },
    labelOf: (component) => {
      const [status, api] = splitComponent(component);
      return `${integrationApiGroupLabel(groupOf(api))}: ${api} ${status}`;
    },
    descriptionOf: (component) => {
      const [status, api] = splitComponent(component);
      return `Live calls to ${INTEGRATION_ORG_LABELS[org]}'s ${api} that ended with ${status}.`;
    },
    sql: integrationLongFormSql({ hourly: false, ...query }),
    hourlySql: integrationLongFormSql({ hourly: true, ...query }),
  };
};

// Where the request that made each call came from.
const INTEGRATION_SOURCE_LABELS = {
  "submit": "Submit",
  "spreadsheets": "Spreadsheets",
  "diya-gl": "diya-gl.co.uk",
  "github": "GitHub pipelines",
  "workstation": "Developer workstation",
  "mcp-anonymous": "MCP calls with no sign-in",
  "scheduled": "Scheduled jobs",
  "other": "Other",
  "unknown": "Unknown",
};

// One line per source and status class, for every organisation or for one.
const integrationSourcesMode = ({ org }) => {
  const sources = Object.keys(INTEGRATION_SOURCE_LABELS);
  const orgName = org ? INTEGRATION_ORG_LABELS[org] : "every organisation";
  const query = {
    componentExpression: `source || ' ' || ${INTEGRATION_STATUS_CLASS}`,
    valueExpression: "sum(calls)",
    where: "target = 'live'" + (org ? ` AND org = '${org}'` : ""),
  };
  const sourceLabel = (source) => INTEGRATION_SOURCE_LABELS[source] ?? source;
  return {
    id: org ? `${org}-sources` : "all-sources",
    label: org ? `${INTEGRATION_ORG_LABELS[org]} by source` : "All by source",
    total: "All requests",
    totalDescription: `Live calls to ${orgName} from every source added together.`,
    orderOf: (component) => {
      const [source, status] = splitComponent(component);
      const position = sources.indexOf(source);
      return `${position < 0 ? sources.length : position} ${status}`;
    },
    labelOf: (component) => {
      const [source, status] = splitComponent(component);
      return `${sourceLabel(source)} ${status}`;
    },
    descriptionOf: (component) => {
      const [source, status] = splitComponent(component);
      return `Live calls to ${orgName} made for a request from ${sourceLabel(source)}, that ended with ${status}.`;
    },
    sql: integrationLongFormSql({ hourly: false, ...query }),
    hourlySql: integrationLongFormSql({ hourly: true, ...query }),
  };
};

const integrationDurationMode = ({ id, label }) => {
  const where = "target = 'live'";
  const valueExpression = "sum(total_ms) / nullif(sum(calls), 0)";
  return {
    id,
    label,
    unit: "ms",
    total: null,
    componentOrder: Object.keys(INTEGRATION_ORG_LABELS),
    classes: CALL_CLASSES,
    classPhrases: CALL_CLASS_PHRASES,
    labelOf: (component) => INTEGRATION_ORG_LABELS[component] ?? component,
    descriptionOf: (component) =>
      `Average time until ${INTEGRATION_ORG_LABELS[component] ?? component} answered a live call, or until it failed.`,
    sql: integrationLongFormSql({ hourly: false, componentExpression: "org || " + CALL_CLASS_COMPONENT, valueExpression, where }),
    hourlySql: integrationLongFormSql({ hourly: true, componentExpression: "org || " + CALL_CLASS_COMPONENT, valueExpression, where }),
  };
};

export function integrationCharts() {
  return [
    {
      id: "integration-requests",
      objectiveId: "integrations",
      title: "API requests by organisation and status",
      unit: "count",
      note: "Live calls to HMRC, Companies House and Stripe, from the call records, by the class of the caller. The customer lines and the unknown lines (calls recorded before the caller was recorded) show at the start; the lines for test users, probes, and operators with scheduled jobs start hidden and stay in the legend. A call with no response reads failed. The by-group and by-API modes split an organisation's calls by the APIs they reached, and the by-source modes by where the request that made them came from: Submit and its MCP server, MCP tool calls with no sign-in, the spreadsheets site, diya-gl.co.uk, GitHub pipelines, a developer workstation, scheduled jobs, or other. Days and hours are UTC.",
      modes: [
        integrationRequestsMode({ id: "all", label: "All" }),
        ...Object.entries(INTEGRATION_ORG_LABELS).map(([org, label]) => integrationRequestsMode({ id: org, label, org })),
        ...Object.keys(INTEGRATION_ORG_LABELS).flatMap((org) => [integrationGroupsMode({ org }), integrationApisMode({ org })]),
        integrationSourcesMode({}),
        ...Object.keys(INTEGRATION_ORG_LABELS).map((org) => integrationSourcesMode({ org })),
      ],
    },
    {
      id: "integration-duration",
      objectiveId: "integrations",
      title: "Average API request duration",
      unit: "ms",
      note: "Live calls only, from the call records, by the class of the caller; the customer lines and the unknown lines (calls recorded before the caller was recorded) show at the start. The time until the response arrived, or until the call failed, averaged over the calls of each day or hour. API requests by organisation and status counts the calls each average is taken over. Days and hours are UTC.",
      modes: [integrationDurationMode({ id: "organisation", label: "By organisation" })],
    },
  ];
}
