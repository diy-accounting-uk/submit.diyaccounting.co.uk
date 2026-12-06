#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/bin/dynamodb.js

import path from "path";
import { fileURLToPath } from "url";
import { readFileSync } from "fs";
import { dotenvConfigIfNotBlank } from "../lib/env.js";
import { CreateTableCommand, DescribeTableCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import dynalite from "dynalite";

dotenvConfigIfNotBlank({ path: ".env" });

import { createLogger } from "../lib/logger.js";

const logger = createLogger({ source: "app/bin/dynamodb.js" });

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Read configuration from cdk.json
const cdkJsonPath = path.join(__dirname, "../../cdk-application/cdk.json");
logger.info(`Reading CDK configuration from ${cdkJsonPath}`);
const cdkConfig = JSON.parse(readFileSync(cdkJsonPath, "utf8"));
const context = cdkConfig.context || {};
logger.info("CDK context:", context);

function startDynaliteServer({ host = "127.0.0.1", port = 9000 } = {}) {
  const server = dynalite({ createTableMs: 0 });
  return new Promise((resolve, reject) => {
    server.listen(port, host, (err) => {
      if (err) return reject(err);
      // If using port 0, retrieve the actual bound port from server.address()
      const addr = server.address();
      const actualPort = typeof addr === "object" && addr && "port" in addr ? addr.port : port;
      const endpoint = `http://${host}:${actualPort}`;
      resolve({ server, endpoint });
    });
  });
}

export async function startDynamoDB() {
  // Start a single, consistent local DynamoDB-like server (dynalite)
  const host = process.env.DYNAMODB_HOST || "127.0.0.1";
  // Allow tests to request a random free port with DYNAMODB_PORT=0
  const rawPort = process.env.DYNAMODB_PORT;
  const port = Number.isFinite(Number(rawPort)) ? Number(rawPort) : 9000;
  const { server, endpoint } = await startDynaliteServer({ host, port });
  const stop = async () => {
    try {
      server.close();
    } catch (error) {
      logger.error("Error stopping dynalite server:", error);
    }
  };
  return { endpoint, container: null, stop };
}

// Create bundle table if it doesn't exist
export async function ensureBundleTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring bundle table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "hashedSub", KeyType: "HASH" },
            { AttributeName: "bundleId", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "hashedSub", AttributeType: "S" },
            { AttributeName: "bundleId", AttributeType: "S" },
            { AttributeName: "expiry", AttributeType: "S" },
          ],
          GlobalSecondaryIndexes: [
            {
              IndexName: "bundleId-expiry-index",
              KeySchema: [
                { AttributeName: "bundleId", KeyType: "HASH" },
                { AttributeName: "expiry", KeyType: "RANGE" },
              ],
              Projection: { ProjectionType: "KEYS_ONLY" },
            },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create HMRC API requests table if it doesn't exist
export async function ensureHmrcApiRequestsTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring HMRC API requests table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "hashedSub", KeyType: "HASH" },
            { AttributeName: "id", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "hashedSub", AttributeType: "S" },
            { AttributeName: "id", AttributeType: "S" },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create general async requests table if it doesn't exist
export async function ensureAsyncRequestsTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring async requests table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "hashedSub", KeyType: "HASH" },
            { AttributeName: "requestId", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "hashedSub", AttributeType: "S" },
            { AttributeName: "requestId", AttributeType: "S" },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create the activity charges table if it doesn't exist - one item per (user, activity, subject),
// hashedSub the partition key and chargeKey (buildChargeKey(activityId, subjectKey)) the sort key,
// matching dynamoDbActivityChargeRepository.js.
export async function ensureActivityChargesTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring activity charges table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "hashedSub", KeyType: "HASH" },
            { AttributeName: "chargeKey", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "hashedSub", AttributeType: "S" },
            { AttributeName: "chargeKey", AttributeType: "S" },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create the account activity table if it does not exist - one item per event, matching
// dynamoDbAccountActivityRepository.js (hashedSub, activityKey).
export async function ensureAccountActivityTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring account activity table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "hashedSub", KeyType: "HASH" },
            { AttributeName: "activityKey", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "hashedSub", AttributeType: "S" },
            { AttributeName: "activityKey", AttributeType: "S" },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create the security state table if it doesn't exist - one item per stateKey, matching
// dynamoDbSecurityStateRepository.js (rate limits, mid-session geo, sign-in sessions).
export async function ensureSecurityStateTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring security state table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [{ AttributeName: "stateKey", KeyType: "HASH" }],
          AttributeDefinitions: [{ AttributeName: "stateKey", AttributeType: "S" }],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create receipts table if it doesn't exist
export async function ensureReceiptsTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring receipts table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "hashedSub", KeyType: "HASH" },
            { AttributeName: "receiptId", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "hashedSub", AttributeType: "S" },
            { AttributeName: "receiptId", AttributeType: "S" },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create practice clients table if it doesn't exist. Key schema matches
// dynamoDbPracticeClientRepository.js: partition key is the practice's hashed sub, sort key is
// the client's ULID (or the reserved "practice#profile" sentinel row holding the practice's ARN).
export async function ensurePracticeClientsTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring practice clients table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "hashedSub", KeyType: "HASH" },
            { AttributeName: "clientId", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "hashedSub", AttributeType: "S" },
            { AttributeName: "clientId", AttributeType: "S" },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create MCP sessions table if it doesn't exist. Key schema matches dynamoDbMcpSessionRepository.js.
export async function ensureMcpSessionsTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring MCP sessions table: '${tableName}' exists on endpoint '${endpoint}'`);

  const dynamodb = new DynamoDBClient({
    endpoint,
    region: "us-east-1",
    credentials: { accessKeyId: "dummy", secretAccessKey: "dummy" },
  });

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [{ AttributeName: "sessionId", KeyType: "HASH" }],
          AttributeDefinitions: [{ AttributeName: "sessionId", AttributeType: "S" }],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create passes table if it doesn't exist
export async function ensurePassesTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring passes table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }],
          AttributeDefinitions: [
            { AttributeName: "pk", AttributeType: "S" },
            { AttributeName: "issuedBy", AttributeType: "S" },
            { AttributeName: "createdAt", AttributeType: "S" },
          ],
          GlobalSecondaryIndexes: [
            {
              IndexName: "issuedBy-index",
              KeySchema: [
                { AttributeName: "issuedBy", KeyType: "HASH" },
                { AttributeName: "createdAt", KeyType: "RANGE" },
              ],
              Projection: { ProjectionType: "ALL" },
            },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create the due list table if it doesn't exist. Key schema matches dynamoDbDueListRepository.js:
// partition key is the account's hashed sub, sort key names the item, and one index finds the items
// a daily job is due to act on.
export async function ensureDueListTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring due list table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "hashedSub", KeyType: "HASH" },
            { AttributeName: "sk", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "hashedSub", AttributeType: "S" },
            { AttributeName: "sk", AttributeType: "S" },
            { AttributeName: "job", AttributeType: "S" },
            { AttributeName: "jobOn", AttributeType: "S" },
          ],
          GlobalSecondaryIndexes: [
            {
              IndexName: "job-jobOn-index",
              KeySchema: [
                { AttributeName: "job", KeyType: "HASH" },
                { AttributeName: "jobOn", KeyType: "RANGE" },
              ],
              Projection: { ProjectionType: "ALL" },
            },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create the Companies House cache table if it doesn't exist. Key schema matches
// dynamoDbCompaniesHouseCacheRepository.js: partition key is the company number, sort key names the answer.
export async function ensureCompaniesHouseCacheTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring Companies House cache table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "companyNumber", KeyType: "HASH" },
            { AttributeName: "sk", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "companyNumber", AttributeType: "S" },
            { AttributeName: "sk", AttributeType: "S" },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create commissions table if it doesn't exist. Key schema matches dynamoDbCommissionRepository.js.
export async function ensureCommissionsTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring commissions table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "pk", KeyType: "HASH" },
            { AttributeName: "sk", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "pk", AttributeType: "S" },
            { AttributeName: "sk", AttributeType: "S" },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create the filing fees table if it doesn't exist - pk + sk, matching dynamoDbFilingFeeRepository.js.
export async function ensureFilingFeesTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring filing fees table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "pk", KeyType: "HASH" },
            { AttributeName: "sk", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "pk", AttributeType: "S" },
            { AttributeName: "sk", AttributeType: "S" },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create bundle capacity counter table if it doesn't exist
export async function ensureCapacityTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring capacity table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [{ AttributeName: "bundleId", KeyType: "HASH" }],
          AttributeDefinitions: [{ AttributeName: "bundleId", AttributeType: "S" }],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create subscriptions table if it doesn't exist. Key schema matches dynamoDbSubscriptionRepository.js.
export async function ensureSubscriptionsTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring subscriptions table: '${tableName}' exists on endpoint '${endpoint}'`);

  const dynamodb = new DynamoDBClient({
    endpoint,
    region: "us-east-1",
    credentials: { accessKeyId: "dummy", secretAccessKey: "dummy" },
  });

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
  } catch (err) {
    if (err.name !== "ResourceNotFoundException") {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
    await dynamodb.send(
      new CreateTableCommand({
        TableName: tableName,
        KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }],
        AttributeDefinitions: [{ AttributeName: "pk", AttributeType: "S" }],
        BillingMode: "PAY_PER_REQUEST",
      }),
    );
    logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
  }
}

export async function ensureIntegrationCallsTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring integration calls table: '${tableName}' exists on endpoint '${endpoint}'`);

  const clientConfig = {
    endpoint,
    region: "us-east-1",
    credentials: {
      accessKeyId: "dummy",
      secretAccessKey: "dummy",
    },
  };
  const dynamodb = new DynamoDBClient(clientConfig);

  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name === "ResourceNotFoundException") {
      logger.info(`[dynamodb]: ℹ️ Table '${tableName}' not found on endpoint '${endpoint}', creating...`);
      await dynamodb.send(
        new CreateTableCommand({
          TableName: tableName,
          KeySchema: [
            { AttributeName: "pk", KeyType: "HASH" },
            { AttributeName: "sk", KeyType: "RANGE" },
          ],
          AttributeDefinitions: [
            { AttributeName: "pk", AttributeType: "S" },
            { AttributeName: "sk", AttributeType: "S" },
          ],
          BillingMode: "PAY_PER_REQUEST",
        }),
      );
      logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
    } else {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
  }
}

// Create the VAT payment journeys table if it doesn't exist. Key schema matches
// dynamoDbVatPaymentJourneyRepository.js.
export async function ensureVatPaymentJourneysTableExists(tableName, endpoint) {
  logger.info(`[dynamodb]: Ensuring VAT payment journeys table: '${tableName}' exists on endpoint '${endpoint}'`);
  const dynamodb = new DynamoDBClient({ endpoint, region: "us-east-1", credentials: { accessKeyId: "dummy", secretAccessKey: "dummy" } });
  try {
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    logger.info(`[dynamodb]: ✅ Table '${tableName}' already exists on endpoint '${endpoint}'`);
  } catch (err) {
    if (err.name !== "ResourceNotFoundException") {
      throw new Error(`[dynamodb]: Failed to check/create table: ${err.message} on endpoint '${endpoint}'`, { cause: err });
    }
    await dynamodb.send(
      new CreateTableCommand({
        TableName: tableName,
        KeySchema: [
          { AttributeName: "hashedSub", KeyType: "HASH" },
          { AttributeName: "clientJourneyId", KeyType: "RANGE" },
        ],
        AttributeDefinitions: [
          { AttributeName: "hashedSub", AttributeType: "S" },
          { AttributeName: "clientJourneyId", AttributeType: "S" },
        ],
        BillingMode: "PAY_PER_REQUEST",
      }),
    );
    logger.info(`[dynamodb]: ✅ Created table '${tableName}' on endpoint '${endpoint}'`);
  }
}

// Every table the local server needs, keyed by the environment variable that names it. The
// behaviour-test helper and the simulator start script both create these through
// ensureConfiguredTablesExist, so the two cannot drift apart.
const CONFIGURED_TABLES = [
  ["BUNDLE_DYNAMODB_TABLE_NAME", ensureBundleTableExists],
  ["HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME", ensureHmrcApiRequestsTableExists],
  ["INTEGRATION_CALLS_DYNAMODB_TABLE_NAME", ensureIntegrationCallsTableExists],
  ["RECEIPTS_DYNAMODB_TABLE_NAME", ensureReceiptsTableExists],
  ["PASSES_DYNAMODB_TABLE_NAME", ensurePassesTableExists],
  ["COMMISSIONS_DYNAMODB_TABLE_NAME", ensureCommissionsTableExists],
  ["SUBSCRIPTIONS_DYNAMODB_TABLE_NAME", ensureSubscriptionsTableExists],
  ["BUNDLE_CAPACITY_DYNAMODB_TABLE_NAME", ensureCapacityTableExists],
  ["PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", ensurePracticeClientsTableExists],
  ["DUE_LIST_DYNAMODB_TABLE_NAME", ensureDueListTableExists],
  ["VAT_PAYMENT_JOURNEYS_DYNAMODB_TABLE_NAME", ensureVatPaymentJourneysTableExists],
  ["COMPANIES_HOUSE_CACHE_DYNAMODB_TABLE_NAME", ensureCompaniesHouseCacheTableExists],
  ["MCP_SESSIONS_DYNAMODB_TABLE_NAME", ensureMcpSessionsTableExists],
  ["ASYNC_REQUESTS_DYNAMODB_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["BUNDLE_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["BUNDLE_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_VAT_RETURN_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_VAT_RETURN_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_VAT_OBLIGATION_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_VAT_LIABILITIES_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_VAT_PAYMENTS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_VAT_PENALTIES_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_BUSINESS_DETAILS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_OBLIGATIONS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_SELF_EMPLOYMENT_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_SELF_EMPLOYMENT_PERIODS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_SELF_EMPLOYMENT_PERIOD_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_SELF_EMPLOYMENT_PERIOD_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_UK_PROPERTY_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_UK_PROPERTY_PERIODS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_UK_PROPERTY_PERIOD_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_UK_PROPERTY_PERIOD_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_UK_PROPERTY_ANNUAL_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_UK_PROPERTY_ANNUAL_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_FOREIGN_PROPERTY_PERIOD_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_FOREIGN_PROPERTY_PERIOD_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_FOREIGN_PROPERTY_PERIOD_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_FOREIGN_PROPERTY_ANNUAL_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_FOREIGN_PROPERTY_ANNUAL_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_FOREIGN_PROPERTY_DETAILS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_FOREIGN_PROPERTY_DETAILS_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_FOREIGN_PROPERTY_DETAILS_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_SELF_EMPLOYMENT_ANNUAL_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_SELF_EMPLOYMENT_ANNUAL_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CRYSTALLISATION_OBLIGATIONS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_STATUS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_BSAS_TRIGGER_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_BSAS_SELF_EMPLOYMENT_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_BSAS_SELF_EMPLOYMENT_ADJUST_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_BSAS_UK_PROPERTY_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_BSAS_UK_PROPERTY_ADJUST_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_BSAS_FOREIGN_PROPERTY_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_BSAS_FOREIGN_PROPERTY_ADJUST_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CALCULATION_TRIGGER_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CALCULATION_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_FINAL_DECLARATION_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_VAT_ASSIST_REPORT_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_VAT_ASSIST_ACKNOWLEDGE_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_ASSIST_REPORT_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_ASSIST_ACKNOWLEDGE_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_LOSSES_AND_CLAIMS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_LOSSES_AND_CLAIMS_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_LOSSES_AND_CLAIMS_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_TAX_LIABILITY_ADJUSTMENTS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_ACCOUNT_BALANCE_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_ACCOUNT_PAYMENTS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_ACCOUNT_CHARGE_HISTORY_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CODING_OUT_AMOUNTS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CODING_OUT_STATUS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_PENALTIES_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_TAX_LIABILITY_ADJUSTMENTS_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_TAX_LIABILITY_ADJUSTMENTS_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_PENSION_RELIEFS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_PENSION_RELIEFS_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_PENSION_RELIEFS_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_GIFT_AID_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_GIFT_AID_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_GIFT_AID_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_STATE_BENEFITS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_STATE_BENEFITS_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_STATE_BENEFITS_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_STATE_BENEFIT_AMOUNTS_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CHILD_BENEFIT_CHARGE_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CHILD_BENEFIT_CHARGE_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CHILD_BENEFIT_CHARGE_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_INCOME_SUMMARY_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CIS_DEDUCTIONS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CIS_DEDUCTIONS_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CIS_DEDUCTIONS_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_CIS_DEDUCTIONS_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_DIVIDENDS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_DIVIDENDS_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_DIVIDENDS_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_SAVINGS_ACCOUNTS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_SAVINGS_ACCOUNTS_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_SAVINGS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_SAVINGS_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_EMPLOYMENTS_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_EMPLOYMENTS_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_EMPLOYMENTS_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_EMPLOYMENT_PAY_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_EMPLOYMENT_PAY_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_EMPLOYMENT_IGNORE_POST_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_PENSIONS_INCOME_GET_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_PENSIONS_INCOME_PUT_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["HMRC_ITSA_PENSIONS_INCOME_DELETE_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME", ensureAsyncRequestsTableExists],
  ["ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME", ensureActivityChargesTableExists],
  ["ACCOUNT_ACTIVITY_DYNAMODB_TABLE_NAME", ensureAccountActivityTableExists],
  ["FILING_FEES_DYNAMODB_TABLE_NAME", ensureFilingFeesTableExists],
  ["SECURITY_STATE_DYNAMODB_TABLE_NAME", ensureSecurityStateTableExists],
];

// Create each table whose environment variable is set, on the dynalite endpoint.
export async function ensureConfiguredTablesExist(endpoint) {
  for (const [envName, ensureTable] of CONFIGURED_TABLES) {
    const tableName = process.env[envName];
    if (tableName) await ensureTable(tableName, endpoint);
  }
}

// Only start the server if this file is being run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  let stop;

  try {
    logger.info("Starting local DynamoDB (dynalite) server...");
    const started = await startDynamoDB();
    stop = started.stop;
    const endpoint = started.endpoint;
    console.log(`DynamoDB started url=${endpoint}`);

    await ensureConfiguredTablesExist(endpoint);

    logger.info("DynamoDB Local server is running. Press CTRL-C to stop.");

    // Handle graceful shutdown
    let isShuttingDown = false;
    const gracefulShutdown = async (signal) => {
      if (isShuttingDown) return;
      isShuttingDown = true;

      logger.info(`\nReceived ${signal}. Shutting down DynamoDB Local server...`);
      try {
        await stop?.();
        logger.info("DynamoDB Local server stopped successfully.");
      } catch (error) {
        logger.error("Error stopping DynamoDB Local server:", error);
      }
      process.exit(0);
    };

    // Listen for termination signals
    process.on("SIGINT", () => gracefulShutdown("SIGINT"));
    process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));

    // Keep the process alive
    const keepAlive = setInterval(() => {
      // This interval keeps the process running
    }, 1000);

    // Clean up interval on exit
    process.on("exit", () => {
      clearInterval(keepAlive);
    });
  } catch (error) {
    logger.error("Failed to start DynamoDB Local server:", error);
    process.exit(1);
  }
}
