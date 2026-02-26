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
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, computed, inject, viewChild } from '@angular/core';
import { UntypedFormControl, UntypedFormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, of, switchMap } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { GioFormFocusInvalidModule, GioSaveBarModule } from '@gravitee/ui-particles-angular';

import { ApiProductPlanV2Service } from '../../../../services-ngx/api-product-plan-v2.service';
import { GioPermissionService } from '../../../../shared/components/gio-permission/gio-permission.service';
import { SnackBarService } from '../../../../services-ngx/snack-bar.service';
import { AVAILABLE_PLANS_FOR_MENU, PlanFormType, PlanMenuItemVM } from '../../../../services-ngx/constants.service';
import { CreatePlanV4, Plan, PlanStatus } from '../../../../entities/management-api-v2';
import { ApiPlanFormModule } from '../../../api/component/plan/api-plan-form.module';
import { ApiPlanFormComponent, PlanFormValue } from '../../../api/component/plan/api-plan-form.component';
import { GioGoBackButtonModule } from '../../../../shared/components/gio-go-back-button/gio-go-back-button.module';

@Component({
  selector: 'api-product-plan-edit',
  templateUrl: './api-product-plan-edit.component.html',
  styleUrls: ['./api-product-plan-edit.component.scss'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    RouterModule,
    ReactiveFormsModule,
    MatCardModule,
    MatButtonModule,
    GioFormFocusInvalidModule,
    GioSaveBarModule,
    GioGoBackButtonModule,
    ApiPlanFormModule,
  ],
})
export class ApiProductPlanEditComponent {
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly planService = inject(ApiProductPlanV2Service);
  private readonly permissionService = inject(GioPermissionService);
  private readonly snackBarService = inject(SnackBarService);

  private readonly apiPlanForm = viewChild<ApiPlanFormComponent>('apiPlanForm');

  protected readonly hasNextStep = computed(() => this.apiPlanForm()?.hasNextStep() === true);
  protected readonly hasPreviousStep = computed(() => this.apiPlanForm()?.hasPreviousStep() === true);

  protected mode: 'create' | 'edit' = 'create';
  protected planForm: UntypedFormGroup;
  protected initialPlanFormValue: unknown;
  protected isReadOnly = !this.permissionService.hasAnyMatching(['api_product-plan-u']);
  protected planMenuItem: PlanMenuItemVM;
  protected currentPlanStatus: PlanStatus;

  private get apiProductId(): string {
    return this.activatedRoute.snapshot.params['apiProductId'];
  }

  constructor() {
    this.mode = this.activatedRoute.snapshot.params['planId'] ? 'edit' : 'create';

    const plan$ =
      this.mode === 'edit' ? this.planService.get(this.apiProductId, this.activatedRoute.snapshot.params['planId']) : of(undefined as Plan);

    plan$
      .pipe(
        tap((plan: Plan) => {
          this.currentPlanStatus = plan?.status;
          this.planForm = new UntypedFormGroup({
            plan: new UntypedFormControl({
              value: plan,
              disabled: this.isReadOnly,
            }),
          });
          this.initialPlanFormValue = this.planForm.getRawValue();

          const planFormType = this.mode === 'edit' ? plan.security.type : this.activatedRoute.snapshot.queryParams['selectedPlanMenuItem'];

          this.planMenuItem = AVAILABLE_PLANS_FOR_MENU.find(vm => vm.planFormType === planFormType);
          this.changeDetectorRef.markForCheck();
        }),
        catchError(error => {
          this.snackBarService.error(error.error?.message ?? 'An error occurred.');
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  protected onSubmit(): void {
    if (this.planForm.invalid) {
      return;
    }

    const planFormValue: PlanFormValue = { ...this.planForm.get('plan').value };

    const savePlan$ =
      this.mode === 'edit'
        ? this.planService
            .get(this.apiProductId, this.activatedRoute.snapshot.params['planId'])
            .pipe(switchMap(existing => this.planService.update(this.apiProductId, existing.id, { ...existing, ...planFormValue })))
        : this.planService.create(this.apiProductId, createApiProductPlan(planFormValue, this.planMenuItem.planFormType as PlanFormType));

    savePlan$
      .pipe(
        tap(() => this.snackBarService.success('Configuration successfully saved!')),
        catchError(error => {
          this.snackBarService.error(error.error?.message ?? 'An error occurred while saving configuration.');
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (this.mode === 'edit') {
          this.router.navigate(['../'], {
            relativeTo: this.activatedRoute,
            queryParams: { status: this.currentPlanStatus ?? 'PUBLISHED' },
          });
        } else {
          this.router.navigate(['../'], { relativeTo: this.activatedRoute, queryParams: { status: 'STAGING' } });
        }
      });
  }
}

function createApiProductPlan(planFormValue: PlanFormValue, planFormType: PlanFormType): CreatePlanV4 {
  return {
    ...planFormValue,
    definitionVersion: 'V4',
    mode: 'STANDARD',
    ...(planFormType !== 'PUSH'
      ? {
          security: {
            type: planFormType,
            configuration: planFormValue.security?.configuration,
          },
        }
      : { security: undefined }),
  };
}
