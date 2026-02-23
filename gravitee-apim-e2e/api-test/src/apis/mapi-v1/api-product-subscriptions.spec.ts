/*
 * Copyright (C) 2015 The Gravitee team (http://gravitee.io)
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *         http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import 'dotenv/config';
import fetch from 'node-fetch';
import { APIsApi, ApiType, ApiV4, HttpListener, Listener, PlanMode, PlanSecurityType } from '@gravitee/management-v2-webclient-sdk/src/lib';
import { forManagementV2AsApiUser } from '@gravitee/utils/configuration';
import { MAPIV2ApisFaker } from '@gravitee/fixtures/management/MAPIV2ApisFaker';
import { MAPIV2PlansFaker } from '@gravitee/fixtures/management/MAPIV2PlansFaker';
import { created } from '@lib/jest-utils';
import { faker } from '@faker-js/faker';

const envId = 'DEFAULT';
const orgId = 'DEFAULT';

const v2ApisResourceAsApiPublisher = new APIsApi(forManagementV2AsApiUser());

const managementBaseUrl = process.env.MANAGEMENT_BASE_URL;
const managementV2BaseUrl = process.env.MANAGEMENT_V2_BASE_URL;
const adminUsername = process.env.ADMIN_USERNAME;
const adminPassword = process.env.ADMIN_PASSWORD;

if (!managementBaseUrl) {
  throw new Error('MANAGEMENT_BASE_URL must be defined to run API Product subscription e2e tests');
}
if (!managementV2BaseUrl) {
  throw new Error('MANAGEMENT_V2_BASE_URL must be defined to run API Product subscription e2e tests');
}
if (!adminUsername || !adminPassword) {
  throw new Error('ADMIN_USERNAME and ADMIN_PASSWORD must be defined to run API Product subscription e2e tests');
}

const authHeader = `Basic ${Buffer.from(`${adminUsername}:${adminPassword}`).toString('base64')}`;

interface ApiProduct {
  id: string;
  environmentId: string;
  name: string;
  version: string;
}

interface ApiProductPlan {
  id: string;
  apiId: string;
  name: string;
  status: string;
  validation?: string;
}

interface Application {
  id: string;
  name: string;
}

interface Subscription {
  id: string;
  status: string;
}

describe('API Product subscriptions (management v2)', () => {
  let api: ApiV4;
  let apiProduct: ApiProduct;
  let autoPlan: ApiProductPlan;
  let manualPlan: ApiProductPlan;
  let application: Application;
  let subscriptionAuto: Subscription;
  let subscriptionManual: Subscription;

  beforeAll(async () => {
    const uniqueSuffix = Date.now();

    //
    // 0. Create a V4 PROXY API allowed in API Products
    //
    const listeners: Listener[] = [
      {
        type: 'HTTP',
        paths: [
          {
            path: `/product-subscriptions-${faker.string.alphanumeric(8).toLowerCase()}`,
          },
        ],
      },
    ];

    const apiToCreate = MAPIV2ApisFaker.newApi({
      type: ApiType.PROXY,
      listeners,
      endpointGroups: [
        {
          name: 'default-group',
          type: 'http-proxy',
          endpoints: [
            {
              name: 'default',
              type: 'http-proxy',
              configuration: {
                target: process.env.HTTPBIN_BASE_URL ?? 'http://localhost:8082',
              },
            },
          ],
        },
      ],
      allowedInApiProducts: true,
    });

    api = (await created(
      v2ApisResourceAsApiPublisher.createApiRaw({
        envId,
        createApiV4: apiToCreate,
      }),
    )) as ApiV4;

    // Create application (management v1)
    const appResponse = await fetch(`${managementBaseUrl}/organizations/${orgId}/environments/${envId}/applications`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: `e2e-app-api-product-${uniqueSuffix}`,
        description: 'E2E application for API Product subscription tests',
        type: 'SIMPLE',
      }),
    });
    expect(appResponse.status).toEqual(201);
    application = (await appResponse.json()) as Application;
    expect(application.id).toBeDefined();

    // Create API Product (management v2) and attach the V4 API
    const productResponse = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: `e2e-product-subscriptions-${uniqueSuffix}`,
        description: 'E2E API Product for subscription tests',
        version: '1.0.0',
        apiIds: [api.id],
      }),
    });
    expect(productResponse.status).toEqual(201);
    apiProduct = (await productResponse.json()) as ApiProduct;
    expect(apiProduct.id).toBeDefined();

    // Create AUTO validation plan (API Product plans do not allow KEY_LESS; use API_KEY and full plan payload)
    const autoPlanPayload = MAPIV2PlansFaker.newPlanV4({
      name: `e2e-product-plan-auto-${uniqueSuffix}`,
      description: 'AUTO validation plan for product subscription tests',
      order: 1,
      mode: PlanMode.STANDARD,
      security: { type: PlanSecurityType.API_KEY },
      validation: 'AUTO',
    });
    const autoPlanResponse = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/plans`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(autoPlanPayload),
    });
    expect(autoPlanResponse.status).toEqual(201);
    autoPlan = (await autoPlanResponse.json()) as ApiProductPlan;
    expect(autoPlan.id).toBeDefined();

    // Create MANUAL validation plan (API Product plans do not allow KEY_LESS; use API_KEY and full plan payload)
    const manualPlanPayload = MAPIV2PlansFaker.newPlanV4({
      name: `e2e-product-plan-manual-${uniqueSuffix}`,
      description: 'MANUAL validation plan for product subscription tests',
      order: 2,
      mode: PlanMode.STANDARD,
      security: { type: PlanSecurityType.API_KEY },
      validation: 'MANUAL',
    });
    const manualPlanResponse = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/plans`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(manualPlanPayload),
    });
    expect(manualPlanResponse.status).toEqual(201);
    manualPlan = (await manualPlanResponse.json()) as ApiProductPlan;
    expect(manualPlan.id).toBeDefined();

    // Publish both plans so they can be subscribed
    const publishAutoResponse = await fetch(
      `${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/plans/${autoPlan.id}/_publish`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
        },
      },
    );
    expect(publishAutoResponse.status).toEqual(200);
    autoPlan = (await publishAutoResponse.json()) as ApiProductPlan;
    expect(autoPlan.status).toEqual('PUBLISHED');

    const publishManualResponse = await fetch(
      `${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/plans/${manualPlan.id}/_publish`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
        },
      },
    );
    expect(publishManualResponse.status).toEqual(200);
    manualPlan = (await publishManualResponse.json()) as ApiProductPlan;
    expect(manualPlan.status).toEqual('PUBLISHED');
  });

  /**
   * Scenario A — Create subscription (AUTO)
   * AUTO validation should directly result in an ACCEPTED / ACTIVE subscription.
   */
  test('should create subscription with AUTO validation plan', async () => {
    const response = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/subscriptions`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        applicationId: application.id,
        planId: autoPlan.id,
      }),
    });

    expect(response.status).toEqual(201);
    subscriptionAuto = (await response.json()) as Subscription;
    expect(subscriptionAuto.id).toBeDefined();
    // Depending on implementation this might be ACCEPTED or ACTIVE,
    // but it should not remain PENDING when validation is AUTO.
    expect(subscriptionAuto.status).not.toEqual('PENDING');
  });

  /**
   * Scenario B — Manual approval flow
   * MANUAL validation should create a PENDING subscription which can be ACCEPTED.
   */
  test('should create PENDING subscription then accept it for MANUAL plan', async () => {
    const createResponse = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/subscriptions`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        applicationId: application.id,
        planId: manualPlan.id,
      }),
    });

    expect(createResponse.status).toEqual(201);
    subscriptionManual = (await createResponse.json()) as Subscription;
    expect(subscriptionManual.id).toBeDefined();
    expect(subscriptionManual.status).toEqual('PENDING');

    const acceptResponse = await fetch(
      `${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/subscriptions/${subscriptionManual.id}/_accept`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Approved by e2e test' }),
      },
    );

    expect(acceptResponse.status).toEqual(200);
    const accepted = (await acceptResponse.json()) as Subscription;
    expect(accepted.status).toEqual('ACCEPTED');
  });

  /**
   * Scenario C — Reject subscription
   */
  test('should reject a PENDING subscription', async () => {
    const createResponse = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/subscriptions`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        applicationId: application.id,
        planId: manualPlan.id,
      }),
    });
    expect(createResponse.status).toEqual(201);
    const toReject = (await createResponse.json()) as Subscription;
    expect(toReject.status).toEqual('PENDING');

    const rejectResponse = await fetch(
      `${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/subscriptions/${toReject.id}/_reject`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Rejected by e2e test' }),
      },
    );

    expect(rejectResponse.status).toEqual(200);
    const rejected = (await rejectResponse.json()) as Subscription;
    expect(rejected.status).toEqual('REJECTED');
  });

  /**
   * Scenario D — Re-subscribe after rejection / closure
   * Ensures that after a subscription is closed, a new one can be created.
   */
  test('should allow re-subscribe after subscription is closed', async () => {
    // Create & accept subscription
    const createResponse = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/subscriptions`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        applicationId: application.id,
        planId: manualPlan.id,
      }),
    });
    expect(createResponse.status).toEqual(201);
    const created = (await createResponse.json()) as Subscription;

    const acceptResponse = await fetch(
      `${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/subscriptions/${created.id}/_accept`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Approved for close scenario' }),
      },
    );
    expect(acceptResponse.status).toEqual(200);

    // Close subscription
    const closeResponse = await fetch(
      `${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/subscriptions/${created.id}/_close`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
        },
      },
    );
    expect(closeResponse.status).toEqual(200);
    const closed = (await closeResponse.json()) as Subscription;
    expect(closed.status).toEqual('CLOSED');

    // Re-subscribe with same application & plan
    const resubscribeResponse = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/subscriptions`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        applicationId: application.id,
        planId: manualPlan.id,
      }),
    });
    expect(resubscribeResponse.status).toEqual(201);
    const resubscribed = (await resubscribeResponse.json()) as Subscription;
    expect(resubscribed.id).not.toEqual(created.id);
  });

  afterAll(async () => {
    if (application?.id) {
      await fetch(`${managementBaseUrl}/organizations/${orgId}/environments/${envId}/applications/${application.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: authHeader,
        },
      });
    }

    if (apiProduct?.id) {
      await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: authHeader,
        },
      });
    }
  });
});
