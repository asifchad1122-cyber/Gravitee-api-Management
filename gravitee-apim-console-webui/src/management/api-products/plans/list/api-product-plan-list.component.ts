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
import { Component, DestroyRef, inject } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, filter, map, Observable, of, switchMap } from 'rxjs';
import { CdkDragDrop } from '@angular/cdk/drag-drop';
import { orderBy } from 'lodash';
import {
  GioConfirmAndValidateDialogComponent,
  GioConfirmAndValidateDialogData,
  GioConfirmDialogComponent,
  GioConfirmDialogData,
} from '@gravitee/ui-particles-angular';
import { MatDialog } from '@angular/material/dialog';

import { ApiProductPlanV2Service } from '../../../../services-ngx/api-product-plan-v2.service';
import { ApiProductV2Service } from '../../../../services-ngx/api-product-v2.service';
import { GioPermissionService } from '../../../../shared/components/gio-permission/gio-permission.service';
import { SnackBarService } from '../../../../services-ngx/snack-bar.service';
import { ConstantsService, PlanMenuItemVM } from '../../../../services-ngx/constants.service';
import { Plan, PLAN_STATUS, PlanStatus } from '../../../../entities/management-api-v2';
import { PlanListComponent, PlanDS } from '../../../api/component/plan/plan-list/plan-list.component';

const API_PRODUCT_PLAN_TYPES = ['API_KEY', 'JWT', 'MTLS'] as const;

@Component({
  selector: 'api-product-plan-list',
  templateUrl: './api-product-plan-list.component.html',
  styleUrls: ['./api-product-plan-list.component.scss'],
  standalone: true,
  imports: [PlanListComponent],
})
export class ApiProductPlanListComponent {
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly plansService = inject(ApiProductPlanV2Service);
  private readonly apiProductV2Service = inject(ApiProductV2Service);
  private readonly constantsService = inject(ConstantsService);
  private readonly permissionService = inject(GioPermissionService);
  private readonly matDialog = inject(MatDialog);
  private readonly snackBarService = inject(SnackBarService);

  protected plansTableDS: PlanDS[] = [];
  protected isLoadingData = true;
  protected apiPlanStatus: { name: PlanStatus; number: number | null }[] = PLAN_STATUS.map(status => ({ name: status, number: null }));
  protected status: PlanStatus;
  protected isReadOnly = !this.permissionService.hasAnyMatching(['api_product-plan-u']);

  protected readonly planMenuItems: PlanMenuItemVM[] = this.constantsService
    .getEnabledPlanMenuItems()
    .filter(p => (API_PRODUCT_PLAN_TYPES as readonly string[]).includes(p.planFormType));

  private get apiProductId(): string {
    return this.activatedRoute.snapshot.params['apiProductId'];
  }

  constructor() {
    this.status = this.activatedRoute.snapshot.queryParams?.['status'] ?? 'PUBLISHED';
    this.loadPlans(this.status, true);
  }

  protected onStatusFilterChanged(status: PlanStatus): void {
    this.status = status;
    this.loadPlans(status);
  }

  protected onPlanTypeSelected(planFormType: string): void {
    this.router.navigate(['./new'], {
      relativeTo: this.activatedRoute,
      queryParams: { selectedPlanMenuItem: planFormType },
    });
  }

  protected onPlanReordered(event: CdkDragDrop<string[]>): void {
    const currentData = [...this.plansTableDS];
    const elm = currentData[event.previousIndex];
    currentData.splice(event.previousIndex, 1);
    currentData.splice(event.currentIndex, 0, elm);
    this.plansTableDS = [...currentData];

    const movedPlan = { ...this.plansTableDS[event.currentIndex] };
    movedPlan.order = event.currentIndex + 1;
    delete movedPlan.securityTypeLabel;

    this.plansService
      .update(this.apiProductId, movedPlan.id, movedPlan)
      .pipe(
        catchError(({ error }) => {
          this.snackBarService.error(error.message);
          return of({});
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.loadPlans(this.status, true));
  }

  protected onPublishPlan(plan: Plan): void {
    this.matDialog
      .open<GioConfirmDialogComponent, GioConfirmDialogData>(GioConfirmDialogComponent, {
        width: '500px',
        data: {
          title: 'Publish plan',
          content: `Are you sure you want to publish the plan ${plan.name}?`,
          confirmButton: 'Publish',
        },
        role: 'alertdialog',
        id: 'publishPlanDialog',
      })
      .afterClosed()
      .pipe(
        filter(confirm => confirm === true),
        switchMap(() => this.plansService.publish(this.apiProductId, plan.id)),
        catchError(({ error }) => {
          this.snackBarService.error(error.message);
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(published => {
        this.snackBarService.success(`The plan ${published.name} has been published with success.`);
        this.apiProductV2Service.notifyPlanStateChanged();
        this.loadPlans(this.status, true);
      });
  }

  protected onDeprecatePlan(plan: Plan): void {
    this.matDialog
      .open<GioConfirmDialogComponent, GioConfirmDialogData>(GioConfirmDialogComponent, {
        width: '500px',
        data: {
          title: 'Deprecate plan',
          content: `A deprecated plan is no longer available on the Developer Portal and new subscriptions to the plan cannot be created. Existing subscriptions are maintained.<br /><br />Are you sure you want to deprecate the plan: ${plan.name}?`,
          confirmButton: 'Deprecate',
        },
        role: 'alertdialog',
        id: 'deprecatePlanDialog',
      })
      .afterClosed()
      .pipe(
        filter(confirm => confirm === true),
        switchMap(() => this.plansService.deprecate(this.apiProductId, plan.id)),
        catchError(({ error }) => {
          this.snackBarService.error(error.message);
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(deprecated => {
        this.snackBarService.success(`The plan ${deprecated.name} has been deprecated with success.`);
        this.apiProductV2Service.notifyPlanStateChanged();
        this.loadPlans(this.status, true);
      });
  }

  protected onClosePlan(plan: Plan): void {
    this.matDialog
      .open<GioConfirmAndValidateDialogComponent, GioConfirmAndValidateDialogData>(GioConfirmAndValidateDialogComponent, {
        width: '500px',
        data: {
          title: 'Close plan',
          warning: 'This operation is irreversible.',
          validationMessage: `Please, type in the name of the plan <code>${plan.name}</code> to confirm.`,
          validationValue: plan.name,
          content: `No subscription is associated to this plan. You can delete it safely.`,
          confirmButton: 'Yes, close this plan.',
        },
        role: 'alertdialog',
        id: 'closePlanDialog',
      })
      .afterClosed()
      .pipe(
        filter(confirm => confirm === true),
        switchMap(() => this.plansService.close(this.apiProductId, plan.id)),
        catchError(({ error }) => {
          this.snackBarService.error(error.message);
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(closed => {
        this.snackBarService.success(`The plan ${closed.name} has been closed with success.`);
        this.apiProductV2Service.notifyPlanStateChanged();
        this.loadPlans(this.status, true);
      });
  }

  private loadPlans(selectedStatus: PlanStatus, fullReload = false): void {
    if (fullReload) {
      this.isLoadingData = true;
    }

    const getPlans$: Observable<Plan[]> = fullReload
      ? this.plansService.list(this.apiProductId, undefined, [...PLAN_STATUS], undefined, ['-flow'], 1, 9999).pipe(
          map(response => {
            const plansNumber = response.data.reduce(
              (acc, plan) => {
                const status = plan.status.toUpperCase();
                acc[status] = (acc[status] ?? 0) + 1;
                return acc;
              },
              {} as Record<string, number>,
            );
            this.apiPlanStatus.forEach(s => {
              s.number = plansNumber[s.name.toUpperCase()] ?? 0;
            });
            return response.data.filter(p => p.status === selectedStatus);
          }),
        )
      : this.plansService
          .list(this.apiProductId, undefined, [selectedStatus], undefined, ['-flow'], 1, 9999)
          .pipe(map(response => response.data));

    getPlans$
      .pipe(
        map(plans =>
          plans.map(plan => ({
            ...plan,
            securityTypeLabel: this.getSecurityTypeLabel(plan.security?.type),
          })),
        ),
        catchError(({ error }) => {
          this.snackBarService.error(error?.message ?? 'An error occurred while loading plans.');
          return of([]);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(plans => {
        this.plansTableDS = orderBy(plans, 'order', 'asc');
        this.isLoadingData = false;
      });
  }

  private getSecurityTypeLabel(type?: string): string {
    const labels: Record<string, string> = {
      MTLS: 'mTLS',
      API_KEY: 'API Key',
      JWT: 'JWT',
    };
    return labels[type] ?? type ?? '';
  }
}
