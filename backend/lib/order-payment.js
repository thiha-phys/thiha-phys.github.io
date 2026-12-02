export function receivedAmountToStore(paymentMethod, receivedAmount, deliveryFee) {
  return String(paymentMethod).trim().toLocaleLowerCase() === 'cod'
    ? receivedAmount
    : receivedAmount - deliveryFee;
}
