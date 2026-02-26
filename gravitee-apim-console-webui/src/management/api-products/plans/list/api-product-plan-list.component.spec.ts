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
import { ComponentFixture, fakeAsync, TestBed } from '@angular/core/testing';
import { HarnessLoader, parallel } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatTableHarness } from '@angular/material/table/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatButtonToggleHarness } from '@angular/material/button-toggle/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatIconTestingModule } from '@angular/material/icon/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { InteractivityChecker } from '@angular/cdk/a11y';
import { GioConfirmAndValidateDialogHarness } from '@gravitee/ui-particles-angular';
import { ActivatedRoute, Router } from '@angular/router';
import { set } from 'lodash';

import { ApiProductPlanListComponent } from './api-product-plan-list.component';

import { CONSTANTS_TESTING, GioTestingModule } from '../../../../shared/testing';
import { ApiPlansResponse, Plan, PLAN_STATUS, fakePlanV4 } from '../../../../entities/management-api-v2';
import { GioTestingPermissionProvider } from '../../../../shared/components/gio-permission/gio-permission.service';
import { Constants } from '../../../../entities/Constants';
import { SnackBarService } from '../../../../services-ngx/snack-bar.service';
import { ApiProductV2Service } from '../../../../services-ngx/api-product-v2.service';

describe('ApiProductPlanListComponent', () => {
  const API_PRODUCT_ID = 'product-abc';

  let fixture: ComponentFixture<ApiProductPlanListComponent>;
  let loader: HarnessLoader;
  let rootLoader: HarnessLoader;
  let httpTestingController: HttpTestingController;
  let routerNavigateSpy: jest.SpyInstance;
  let notifyPlanStateChangedSpy: jest.SpyInstance;
  const snackBarService = { error: jest.fn(), success: jest.fn() };

  async function init(permissions: string[] = ['api_product-plan-u', 'api_product-plan-r', 'api_product-plan-c']) {
    await TestBed.configureTestingModule({
      imports: [ApiProductPlanListComponent, NoopAnimationsModule, GioTestingModule, MatIconTestingModule],
      providers: [
        { provide: GioTestingPermissionProvider, useValue: permissions },
        { provide: SnackBarService, useValue: snackBarService },
        {
          provide: InteractivityChecker,
          useValue: { isFocusable: () => true },
        },
        {
          provide: Constants,
          useFactory: () => {
            const constants = { ...CONSTANTS_TESTING };
            set(constants, 'env.settings.plan.security', {
              apikey: { enabled: true },
              jwt: { enabled: true },
              mtls: { enabled: true },
              keyless: { enabled: true },
              oauth2: { enabled: true },
            });
            return constants;
          },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { apiProductId: API_PRODUCT_ID }, queryParams: { status: 'PUBLISHED' } },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ApiProductPlanListComponent);
    httpTestingController = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    routerNavigateSpy = jest.spyOn(router, 'navigate');
    notifyPlanStateChangedSpy = jest.spyOn(TestBed.inject(ApiProductV2Service), 'notifyPlanStateChanged');
    loader = TestbedHarnessEnvironment.loader(fixture);
    rootLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
  }

  afterEach(() => {
    httpTestingController.verify();
    jest.clearAllMocks();
  });

  function flushPlansList(plans: Plan[], statuses = [...PLAN_STATUS]) {
    const response: ApiPlansResponse = { data: plans };
    httpTestingController
      .expectOne(
        `${CONSTANTS_TESTING.env.v2BaseURL}/api-products/${API_PRODUCT_ID}/plans?page=1&perPage=9999&statuses=${statuses.join(',')}&fields=-flow`,
      )
      .flush(response);
    fixture.detectChanges();
  }

  describe('plan list table', () => {
    it('shows_empty_message_when_no_plans', fakeAsync(async () => {
      await init();
      fixture.detectChanges();
      flushPlansList([]);

      const table = await loader.getHarness(MatTableHarness);
      expect(await (await table.host()).text()).toContain('There is no plan (yet).');
    }));

    it('shows_plans_in_table_when_loaded', fakeAsync(async () => {
      await init();
      fixture.detectChanges();
      const plan = { ...fakePlanV4({ name: 'JWT Plan', security: { type: 'JWT' }, status: 'PUBLISHED' }) };
      flushPlansList([plan]);

      const table = await loader.getHarness(MatTableHarness.with({ selector: '#plansTable' }));
      const rows = await table.getRows();
      expect(rows).toHaveLength(1);
      const [row] = await parallel(() => rows.map(r => r.getCellTextByIndex()));
      expect(row).toContain('JWT Plan');
    }));

    it('does_not_show_deploy_on_column', fakeAsync(async () => {
      await init();
      fixture.detectChanges();
      flushPlansList([]);

      const table = await loader.getHarness(MatTableHarness.with({ selector: '#plansTable' }));
      const headerRows = await table.getHeaderRows();
      const [headers] = await parallel(() => headerRows.map(r => r.getCellTextByColumnName()));
      expect(headers['deploy-on']).toBeUndefined();
    }));
  });

  describe('plan type menu', () => {
    it('only_shows_api_key_jwt_mtls_plan_types', fakeAsync(async () => {
      await init();
      fixture.detectChanges();
      flushPlansList([]);

      await loader.getHarness(MatButtonHarness.with({ selector: '[aria-label="Add new plan"]' })).then(btn => btn.click());
      const menu = await loader.getHarness(MatMenuHarness);
      const items = await menu.getItems();
      const texts = await parallel(() => items.map(i => i.getText()));

      expect(texts).toEqual(expect.arrayContaining(['API Key', 'JWT', 'mTLS']));
      expect(texts).not.toContain('Keyless (public)');
      expect(texts).not.toContain('OAuth2');
      expect(texts).not.toContain('Push plan');
    }));
  });

  describe('read-only mode', () => {
    it('hides_add_plan_button_when_user_lacks_plan_update_permission', fakeAsync(async () => {
      await init(['api_product-plan-r']);
      fixture.detectChanges();
      flushPlansList([]);

      const btn = await loader.getHarnessOrNull(MatButtonHarness.with({ selector: '[aria-label="Add new plan"]' }));
      expect(btn).toBeNull();
    }));
  });

  describe('status filter', () => {
    it('reloads_plans_when_status_filter_toggled', fakeAsync(async () => {
      await init();
      fixture.detectChanges();
      flushPlansList([fakePlanV4({ status: 'PUBLISHED' })]);

      await loader.getHarness(MatButtonToggleHarness.with({ text: /STAGING/ })).then(btn => btn.toggle());

      const stagingPlan = fakePlanV4({ name: 'Staging Plan', status: 'STAGING', security: { type: 'API_KEY' } });
      flushPlansList([stagingPlan], ['STAGING']);

      const table = await loader.getHarness(MatTableHarness.with({ selector: '#plansTable' }));
      const rows = await table.getRows();
      expect(rows).toHaveLength(1);
    }));
  });

  describe('plan lifecycle actions', () => {
    it('publishes_staging_plan_after_confirmation', fakeAsync(async () => {
      await init();
      fixture.detectChanges();

      const plan = fakePlanV4({ name: 'New Plan', status: 'STAGING', security: { type: 'API_KEY' } });
      flushPlansList([plan]);

      await loader.getHarness(MatButtonToggleHarness.with({ text: /STAGING/ })).then(btn => btn.toggle());
      flushPlansList([plan], ['STAGING']);

      await loader.getHarness(MatButtonHarness.with({ selector: '[aria-label="Publish the plan"]' })).then(btn => btn.click());

      const dialog = await rootLoader.getHarness(MatDialogHarness.with({ selector: '#publishPlanDialog' }));
      await dialog.getHarness(MatButtonHarness.with({ text: 'Publish' })).then(btn => btn.click());

      httpTestingController
        .expectOne(`${CONSTANTS_TESTING.env.v2BaseURL}/api-products/${API_PRODUCT_ID}/plans/${plan.id}/_publish`, 'POST')
        .flush({ ...plan, status: 'PUBLISHED' });
      fixture.detectChanges();
      flushPlansList([{ ...plan, status: 'PUBLISHED' }]);

      expect(snackBarService.success).toHaveBeenCalledWith(expect.stringContaining('published with success'));
      expect(notifyPlanStateChangedSpy).toHaveBeenCalledTimes(1);
    }));

    it('deprecates_published_plan_after_confirmation', fakeAsync(async () => {
      await init();
      fixture.detectChanges();

      const plan = fakePlanV4({ name: 'Active Plan', status: 'PUBLISHED', security: { type: 'JWT' } });
      flushPlansList([plan]);

      await loader.getHarness(MatButtonHarness.with({ selector: '[aria-label="Deprecate the plan"]' })).then(btn => btn.click());

      const dialog = await rootLoader.getHarness(MatDialogHarness.with({ selector: '#deprecatePlanDialog' }));
      await dialog.getHarness(MatButtonHarness.with({ text: 'Deprecate' })).then(btn => btn.click());

      httpTestingController
        .expectOne(`${CONSTANTS_TESTING.env.v2BaseURL}/api-products/${API_PRODUCT_ID}/plans/${plan.id}/_deprecate`, 'POST')
        .flush({ ...plan, status: 'DEPRECATED' });
      fixture.detectChanges();
      flushPlansList([{ ...plan, status: 'DEPRECATED' }]);

      expect(snackBarService.success).toHaveBeenCalledWith(expect.stringContaining('deprecated with success'));
      expect(notifyPlanStateChangedSpy).toHaveBeenCalledTimes(1);
    }));

    it('closes_plan_after_confirmation', fakeAsync(async () => {
      await init();
      fixture.detectChanges();

      const plan = fakePlanV4({ name: 'Close Me', status: 'PUBLISHED', security: { type: 'API_KEY' } });
      flushPlansList([plan]);

      await loader.getHarness(MatButtonHarness.with({ selector: '[aria-label="Close the plan"]' })).then(btn => btn.click());

      const confirmDialog = await rootLoader.getHarness(GioConfirmAndValidateDialogHarness);
      await confirmDialog.confirm();

      httpTestingController
        .expectOne(`${CONSTANTS_TESTING.env.v2BaseURL}/api-products/${API_PRODUCT_ID}/plans/${plan.id}/_close`, 'POST')
        .flush({ ...plan, status: 'CLOSED' });
      fixture.detectChanges();
      flushPlansList([{ ...plan, status: 'CLOSED' }]);

      expect(snackBarService.success).toHaveBeenCalledWith(expect.stringContaining('closed with success'));
      expect(notifyPlanStateChangedSpy).toHaveBeenCalledTimes(1);
    }));
  });

  describe('selecting a plan type navigates to create route', () => {
    it('navigates_to_new_plan_when_plan_type_selected', fakeAsync(async () => {
      await init();
      fixture.detectChanges();
      flushPlansList([]);

      await loader.getHarness(MatButtonHarness.with({ selector: '[aria-label="Add new plan"]' })).then(btn => btn.click());
      const menu = await loader.getHarness(MatMenuHarness);
      await menu.clickItem({ text: 'API Key' });

      expect(routerNavigateSpy).toHaveBeenCalledWith(
        ['./new'],
        expect.objectContaining({ queryParams: { selectedPlanMenuItem: 'API_KEY' } }),
      );
    }));
  });
});
