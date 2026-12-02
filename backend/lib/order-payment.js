export function receivedAmountToStore(paymentMethod, receivedAmount, deliveryFee) {
  return String(paymentMethod).trim().toLocaleLowerCase() === 'cod' || receivedAmount === 0
    ? receivedAmount
    : receivedAmount - deliveryFee;
}

export function receivedAmountForSummary({
  paymentMethod,
  storedReceived,
  deliveryFee,
  enteredReceived,
  codStatementCharge
}) {
  const amount = (value) => {
    const parsed = Number(String(value ?? '0').replaceAll(',', ''));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  if (String(paymentMethod).trim().toLocaleLowerCase() === 'cod') {
    return amount(codStatementCharge);
  }
  if (enteredReceived !== undefined && enteredReceived !== null && enteredReceived !== '') {
    return amount(enteredReceived);
  }
  const received = amount(storedReceived);
  return received > 0 ? received + amount(deliveryFee) : 0;
}
