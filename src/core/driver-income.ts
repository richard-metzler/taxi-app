/**
 * Справочный доход водителя за период. Отменённые заказы не являются заработком,
 * даже если после принятия им была рассчитана предварительная стоимость.
 */
export function completedIncome(trips: readonly { status: string; price: number }[]): number {
  return trips
    .filter((trip) => trip.status === "completed")
    .reduce((sum, trip) => sum + trip.price, 0);
}
