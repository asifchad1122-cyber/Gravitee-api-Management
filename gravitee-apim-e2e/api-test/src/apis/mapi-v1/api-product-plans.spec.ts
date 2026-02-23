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

const envId = 'DEFAULT';

const managementV2BaseUrl = process.env.MANAGEMENT_V2_BASE_URL;
const adminUsername = process.env.ADMIN_USERNAME;
const adminPassword = process.env.ADMIN_PASSWORD;

if (!managementV2BaseUrl) {
  throw new Error('MANAGEMENT_V2_BASE_URL must be defined to run API Product plan e2e tests');
}
if (!adminUsername || !adminPassword) {
  throw new Error('ADMIN_USERNAME and ADMIN_PASSWORD must be defined to run API Product plan e2e tests');
}

const authHeader = `Basic ${Buffer.from(`${adminUsername}:${adminPassword}`).toString('base64')}`;

interface ApiProduct {
  id: string;
  environmentId: string;
  name: string;
  description?: string;
  version: string;
}

interface ApiProductPlan {
  id: string;
  apiId: string;
  name: string;
  description?: string;
  security: {
    type: string;
    configuration?: unknown;
  };
  mode?: string;
  status?: string;
}

describe('API Product plans (management v2)', () => {
  let apiProduct: ApiProduct;
  let plan: ApiProductPlan;

  beforeAll(async () => {
    const apiProductName = `e2e-product-plans-${Date.now()}`;

    // Create dedicated API Product for plan tests
    const createResponse = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: apiProductName,
        description: 'E2E API Product for plan tests',
        version: '1.0.0',
      }),
    });

    expect(createResponse.status).toEqual(201);
    apiProduct = (await createResponse.json()) as ApiProduct;
    expect(apiProduct.id).toBeDefined();
  });

  /**
   * Scenario A — Create plan inside product
   * Covers:
   * - Plan attach logic
   * - Basic validation (required fields, default status)
   */
  test('should create plan inside API Product and attach it to product', async () => {
    const planName = `e2e-product-plan-${Date.now()}`;

    const createPlanResponse = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/plans`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: planName,
        description: 'Plan attached to API Product',
        order: 1,
        security: {
          type: 'KEY_LESS',
        },
        validation: 'AUTO',
      }),
    });

    expect(createPlanResponse.status).toEqual(201);
    plan = (await createPlanResponse.json()) as ApiProductPlan;
    expect(plan.id).toBeDefined();
    expect(plan.apiId).toEqual(apiProduct.id);
    expect(plan.name).toEqual(planName);
    expect(plan.security.type).toEqual('KEY_LESS');

    // Verify plan is listed under product plans
    const listPlansResponse = await fetch(
      `${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/plans?securities=KEY_LESS`,
      {
        method: 'GET',
        headers: {
          Authorization: authHeader,
        },
      },
    );
    expect(listPlansResponse.status).toEqual(200);
    const listBody = (await listPlansResponse.json()) as {
      data: ApiProductPlan[];
    };
    expect(listBody.data.find((p) => p.id === plan.id)).toBeDefined();
  });

  /**
   * Scenario B — Update plan security / config
   * Covers:
   * - Plan update logic
   */
  test('should update API Product plan security configuration', async () => {
    const updateResponse = await fetch(`${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/plans/${plan.id}`, {
      method: 'PUT',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        description: 'Updated description for API Product plan',
        security: {
          configuration: {
            // For KEY_LESS this is typically empty, but we still ensure the payload is accepted.
          },
        },
      }),
    });

    expect(updateResponse.status).toEqual(200);
    const updatedPlan = (await updateResponse.json()) as ApiProductPlan;
    expect(updatedPlan.description).toEqual('Updated description for API Product plan');
  });

  /**
   * Scenario C — Close / Deprecate plan
   * Covers:
   * - Plan lifecycle transitions
   */
  test('should publish, deprecate then close API Product plan', async () => {
    // Publish
    const publishResponse = await fetch(
      `${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/plans/${plan.id}/_publish`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
        },
      },
    );
    expect(publishResponse.status).toEqual(200);
    const publishedPlan = (await publishResponse.json()) as ApiProductPlan;
    expect(publishedPlan.status).toEqual('PUBLISHED');

    // Deprecate
    const deprecateResponse = await fetch(
      `${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/plans/${plan.id}/_deprecate`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
        },
      },
    );
    expect(deprecateResponse.status).toEqual(200);
    const deprecatedPlan = (await deprecateResponse.json()) as ApiProductPlan;
    expect(deprecatedPlan.status).toEqual('DEPRECATED');

    // Close
    const closeResponse = await fetch(
      `${managementV2BaseUrl}/environments/${envId}/api-products/${apiProduct.id}/plans/${plan.id}/_close`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
        },
      },
    );
    expect(closeResponse.status).toEqual(200);
    const closedPlan = (await closeResponse.json()) as ApiProductPlan;
    expect(closedPlan.status).toEqual('CLOSED');
  });

  afterAll(async () => {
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
