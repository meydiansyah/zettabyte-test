export function paymentAlreadySelected(
  candidate_input,
  oldSelectedPaymentPlanData
) {
  if (
    candidate_input &&
    oldSelectedPaymentPlanData &&
    oldSelectedPaymentPlanData.total_amount &&
    oldSelectedPaymentPlanData.total_amount > 0 &&
    candidate_input.selected_payment_plan &&
    typeof oldSelectedPaymentPlanData === "object" &&
    typeof candidate_input.selected_payment_plan === "object"
  ) {
    for (const [key, value] of Object.entries(
      candidate_input.selected_payment_plan
    )) {
      if (
        String(candidate_input.selected_payment_plan[key]) !==
        String(oldSelectedPaymentPlanData[key])
      ) {
        throw new ApolloError("payment plan is already selected!");
      }
    }
  }
}
