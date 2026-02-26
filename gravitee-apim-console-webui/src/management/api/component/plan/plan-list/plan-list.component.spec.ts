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
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HarnessLoader, parallel } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatTableHarness } from '@angular/material/table/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatButtonToggleHarness } from '@angular/material/button-toggle/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatIconTestingModule } from '@angular/material/icon/testing';
import { RouterTestingModule } from '@angular/router/testing';

import { PlanListComponent, PlanDS } from './plan-list.component';

import { PLAN_STATUS, PlanStatus, fakePlanV4 } from '../../../../../entities/management-api-v2';
import { PlanMenuItemVM } from '../../../../../services-ngx/constants.service';

const PLAN_MENU_ITEMS: PlanMenuItemVM[] = [
  { planFormType: 'API_KEY', name: 'API Key' },
  { planFormType: 'JWT', name: 'JWT' },
  { planFormType: 'MTLS', name: 'mTLS' },
];

describe('PlanListComponent', () => {
  let fixture: ComponentFixture<PlanListComponent>;
  let loader: HarnessLoader;

  function buildPlanStatuses(counts: Partial<Record<PlanStatus, number>> = {}) {
    return PLAN_STATUS.map(name => ({ name, number: counts[name] ?? 0 }));
  }

  async function create(inputs: Partial<{ plans: PlanDS[]; isReadOnly: boolean; showDeployOnColumn: boolean }> = {}) {
    await TestBed.configureTestingModule({
      imports: [PlanListComponent, NoopAnimationsModule, RouterTestingModule, MatIconTestingModule],
    }).compileComponents();

    fixture = TestBed.createComponent(PlanListComponent);
    fixture.componentRef.setInput('planMenuItems', PLAN_MENU_ITEMS);
    fixture.componentRef.setInput('planStatuses', buildPlanStatuses({ PUBLISHED: 1 }));
    fixture.componentRef.setInput('selectedStatus', 'PUBLISHED');
    fixture.componentRef.setInput('isLoadingData', false);
    fixture.componentRef.setInput('plans', inputs.plans ?? []);
    fixture.componentRef.setInput('isReadOnly', inputs.isReadOnly ?? false);
    fixture.componentRef.setInput('showDeployOnColumn', inputs.showDeployOnColumn ?? true);
    fixture.detectChanges();
    loader = TestbedHarnessEnvironment.loader(fixture);
  }

  async function getHeaderColumnNames(): Promise<Record<string, string>> {
    const table = await loader.getHarness(MatTableHarness.with({ selector: '#plansTable' }));
    const headerRows = await table.getHeaderRows();
    return headerRows[0].getCellTextByColumnName();
  }

  describe('column visibility', () => {
    it('shows_deploy_on_column_when_show_deploy_on_column_is_true', async () => {
      await create({ showDeployOnColumn: true });
      const headers = await getHeaderColumnNames();
      expect(headers['deploy-on']).toBe('Deploy on');
    });

    it('hides_deploy_on_column_when_show_deploy_on_column_is_false', async () => {
      await create({ showDeployOnColumn: false });
      const headers = await getHeaderColumnNames();
      expect(headers['deploy-on']).toBeUndefined();
    });

    it('shows_drag_icon_column_when_not_read_only', async () => {
      await create({ isReadOnly: false });
      const headers = await getHeaderColumnNames();
      expect(headers['drag-icon']).toBeDefined();
    });

    it('hides_drag_icon_column_when_read_only', async () => {
      await create({ isReadOnly: true });
      const headers = await getHeaderColumnNames();
      expect(headers['drag-icon']).toBeUndefined();
    });
  });

  describe('empty state', () => {
    it('shows_empty_message_when_no_plans', async () => {
      await create({ plans: [] });
      const table = await loader.getHarness(MatTableHarness);
      expect(await (await table.host()).text()).toContain('There is no plan (yet).');
    });

    it('shows_plan_rows_when_plans_exist', async () => {
      const plan = { ...fakePlanV4({ name: 'My JWT Plan', security: { type: 'JWT' } }), securityTypeLabel: 'JWT' } as PlanDS;
      await create({ plans: [plan] });
      const table = await loader.getHarness(MatTableHarness);
      const rows = await table.getRows();
      expect(rows).toHaveLength(1);
    });
  });

  describe('add new plan button', () => {
    it('shows_add_new_plan_button_when_not_read_only', async () => {
      await create({ isReadOnly: false, plans: [] });
      const btn = await loader.getHarnessOrNull(MatButtonHarness.with({ selector: '[aria-label="Add new plan"]' }));
      expect(btn).not.toBeNull();
    });

    it('hides_add_new_plan_button_when_read_only', async () => {
      await create({ isReadOnly: true, plans: [] });
      const btn = await loader.getHarnessOrNull(MatButtonHarness.with({ selector: '[aria-label="Add new plan"]' }));
      expect(btn).toBeNull();
    });

    it('shows_only_provided_plan_types_in_add_plan_menu', async () => {
      await create({ isReadOnly: false, plans: [] });
      await loader.getHarness(MatButtonHarness.with({ selector: '[aria-label="Add new plan"]' })).then(btn => btn.click());
      const menu = await loader.getHarness(MatMenuHarness);
      const items = await menu.getItems();
      const texts = await parallel(() => items.map(i => i.getText()));
      expect(texts).toEqual(['API Key', 'JWT', 'mTLS']);
    });
  });

  describe('status filter', () => {
    it('renders_status_toggle_buttons_for_all_statuses', async () => {
      await create({});
      const toggles = await loader.getAllHarnesses(MatButtonToggleHarness);
      const labels = await parallel(() => toggles.map(t => t.getText()));
      expect(labels.some(l => l.includes('PUBLISHED'))).toBe(true);
      expect(labels.some(l => l.includes('STAGING'))).toBe(true);
    });
  });
});
