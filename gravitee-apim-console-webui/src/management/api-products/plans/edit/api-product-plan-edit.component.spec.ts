/*
 * Copyright (C) 2026 The Gravitee team (http://gravitee.io)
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
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatIconTestingModule } from '@angular/material/icon/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { InteractivityChecker } from '@angular/cdk/a11y';

import { ApiProductPlanEditComponent } from './api-product-plan-edit.component';

import { CONSTANTS_TESTING, GioTestingModule } from '../../../../shared/testing';
import { fakePlanV4 } from '../../../../entities/management-api-v2';
import { GioTestingPermissionProvider } from '../../../../shared/components/gio-permission/gio-permission.service';
import { SnackBarService } from '../../../../services-ngx/snack-bar.service';

describe('ApiProductPlanEditComponent', () => {
  const API_PRODUCT_ID = 'product-xyz';
  const PLAN_ID = 'plan-123';

  let fixture: ComponentFixture<ApiProductPlanEditComponent>;
  let _loader: HarnessLoader;
  let httpTestingController: HttpTestingController;
  let routerNavigateSpy: jest.SpyInstance;
  const snackBarService = { error: jest.fn(), success: jest.fn() };

  async function setup(params: { planId?: string; queryParams?: Record<string, string> } = {}) {
    await TestBed.configureTestingModule({
      imports: [ApiProductPlanEditComponent, NoopAnimationsModule, GioTestingModule, MatIconTestingModule],
      providers: [
        { provide: GioTestingPermissionProvider, useValue: ['api_product-plan-u', 'api_product-plan-r'] },
        { provide: SnackBarService, useValue: snackBarService },
        {
          provide: InteractivityChecker,
          useValue: { isFocusable: () => true },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              params: { apiProductId: API_PRODUCT_ID, ...(params.planId ? { planId: params.planId } : {}) },
              queryParams: params.queryParams ?? { selectedPlanMenuItem: 'API_KEY' },
            },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ApiProductPlanEditComponent);
    httpTestingController = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    routerNavigateSpy = jest.spyOn(router, 'navigate');
    _loader = TestbedHarnessEnvironment.loader(fixture);
    fixture.detectChanges();
  }

  afterEach(() => {
    httpTestingController.verify();
    jest.clearAllMocks();
  });

  describe('create mode', () => {
    it('initialises_form_in_create_mode_without_fetching_a_plan', fakeAsync(async () => {
      await setup({ queryParams: { selectedPlanMenuItem: 'API_KEY' } });
      tick();
      fixture.detectChanges();

      // No GET plan request should fire in create mode
      httpTestingController.expectNone(`${CONSTANTS_TESTING.env.v2BaseURL}/api-products/${API_PRODUCT_ID}/plans/${PLAN_ID}`);
      // ApiPlanFormComponent fetches the policy schema for the selected plan type
      httpTestingController.match(`${CONSTANTS_TESTING.org.v2BaseURL}/plugins/policies/api-key/schema`).forEach(r => r.flush({}));

      expect(fixture.componentInstance['mode']).toBe('create');
    }));

    it('posts_new_plan_and_navigates_to_staging_list_on_submit', fakeAsync(async () => {
      await setup({ queryParams: { selectedPlanMenuItem: 'JWT' } });
      tick();
      fixture.detectChanges();

      // ApiPlanFormComponent adds validators that require fields; bypass form validity for this test
      jest.spyOn(fixture.componentInstance['planForm'], 'invalid', 'get').mockReturnValue(false);
      fixture.componentInstance['onSubmit']();
      tick();
      fixture.detectChanges();

      const req = httpTestingController.expectOne({
        method: 'POST',
        url: `${CONSTANTS_TESTING.env.v2BaseURL}/api-products/${API_PRODUCT_ID}/plans`,
      });
      expect(req.request.body.definitionVersion).toBe('V4');
      expect(req.request.body.security?.type).toBe('JWT');
      req.flush(fakePlanV4({ id: 'new-plan', status: 'STAGING' }));
      tick();
      fixture.detectChanges();

      // Flush pending schema request to satisfy httpTestingController.verify()
      httpTestingController.match(`${CONSTANTS_TESTING.org.v2BaseURL}/plugins/policies/jwt/schema`).forEach(r => r.flush({}));

      expect(snackBarService.success).toHaveBeenCalledWith('Configuration successfully saved!');
      expect(routerNavigateSpy).toHaveBeenCalledWith(['../'], expect.objectContaining({ queryParams: { status: 'STAGING' } }));
    }));
  });

  describe('edit mode', () => {
    it('loads_existing_plan_and_sets_edit_mode', fakeAsync(async () => {
      await setup({ planId: PLAN_ID });
      const plan = fakePlanV4({ id: PLAN_ID, status: 'PUBLISHED', security: { type: 'API_KEY' } });

      httpTestingController.expectOne(`${CONSTANTS_TESTING.env.v2BaseURL}/api-products/${API_PRODUCT_ID}/plans/${PLAN_ID}`).flush(plan);
      tick();
      fixture.detectChanges();
      httpTestingController.match(`${CONSTANTS_TESTING.org.v2BaseURL}/plugins/policies/api-key/schema`).forEach(r => r.flush({}));

      expect(fixture.componentInstance['mode']).toBe('edit');
      expect(fixture.componentInstance['currentPlanStatus']).toBe('PUBLISHED');
    }));

    it('puts_updated_plan_and_navigates_back_to_plan_status_on_submit', fakeAsync(async () => {
      await setup({ planId: PLAN_ID });
      const plan = fakePlanV4({ id: PLAN_ID, name: 'Original', status: 'PUBLISHED', security: { type: 'API_KEY' } });

      httpTestingController.expectOne(`${CONSTANTS_TESTING.env.v2BaseURL}/api-products/${API_PRODUCT_ID}/plans/${PLAN_ID}`).flush(plan);
      tick();
      fixture.detectChanges();

      // ApiPlanFormComponent adds validators that require fields; bypass form validity for this test
      jest.spyOn(fixture.componentInstance['planForm'], 'invalid', 'get').mockReturnValue(false);
      fixture.componentInstance['onSubmit']();
      tick();
      fixture.detectChanges();

      // Edit mode re-fetches the plan before PUT
      httpTestingController.expectOne(`${CONSTANTS_TESTING.env.v2BaseURL}/api-products/${API_PRODUCT_ID}/plans/${PLAN_ID}`).flush(plan);
      tick();

      const putReq = httpTestingController.expectOne({
        method: 'PUT',
        url: `${CONSTANTS_TESTING.env.v2BaseURL}/api-products/${API_PRODUCT_ID}/plans/${PLAN_ID}`,
      });
      putReq.flush({ ...plan });
      tick();
      fixture.detectChanges();

      // Flush pending schema request to satisfy httpTestingController.verify()
      httpTestingController.match(`${CONSTANTS_TESTING.org.v2BaseURL}/plugins/policies/api-key/schema`).forEach(r => r.flush({}));

      expect(snackBarService.success).toHaveBeenCalledWith('Configuration successfully saved!');
      expect(routerNavigateSpy).toHaveBeenCalledWith(['../'], expect.objectContaining({ queryParams: { status: 'PUBLISHED' } }));
    }));
  });
});
