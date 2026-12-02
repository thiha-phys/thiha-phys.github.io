export function receivedAmountToStore(paymentMethod, receivedAmount, deliveryFee) {
  return String(paymentMethod).trim().toLocaleLowerCase() === 'cod' || receivedAmount === 0
    ? receivedAmount
    : receivedAmount - deliveryFee;
}
