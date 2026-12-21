import type { AvailableOrderView } from "@/shared/driver-types";

/**
 * Заказы, которые показывается водителю: без локально отклонённых и без уже
 * принятых. Принятый заказ попадает в handledIds сразу после accept — иначе
 * следующий рендер (state.currentOrder ещё не обновился, available ещё с заказом)
 * снова открыл бы модалку оффера до перезагрузки.
 */
export function visibleAvailableOrders(
  available: AvailableOrderView[],
  declinedIds: ReadonlySet<string>,
  handledIds: ReadonlySet<string>,
): AvailableOrderView[] {
  return available.filter((order) => !declinedIds.has(order.id) && !handledIds.has(order.id));
}
