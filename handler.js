export async function beforeUpdateCandidate(_id, candidate_input, userId) {
  // *************** find candidate first before update
  const candidateBeforeUpdate = await CandidateModel.findById(_id)
    .select("iban payment_supports parents")
    .lean();

  // *************** if data candidate before update is exist
  if (candidateBeforeUpdate) {
    // *************** if iban in student is different from input
    if (
      (candidate_input.iban ||
        (!candidate_input.iban && candidate_input.iban === "")) &&
      candidateBeforeUpdate.iban &&
      candidateBeforeUpdate.iban !== candidate_input.iban
    ) {
      // *************** create iban history update
      await IbanHistoryUpdateModel.create({
        candidate_id: _id,
        iban: candidate_input.iban,
        iban_before_update: candidateBeforeUpdate.iban,
        user_who_update_id: userId,
      });
    }

    // *************** if iban in payment supports is different from input, then set create history iban
    if (
      candidateBeforeUpdate.payment_supports &&
      candidateBeforeUpdate.payment_supports.length &&
      candidate_input &&
      candidate_input.payment_supports &&
      candidate_input.payment_supports.length
    ) {
      for (const paymentSupportBeforeUpdate of candidateBeforeUpdate.payment_supports) {
        // *************** check iban in payment support is different from input
        let paymentSupportIbanData = candidate_input.payment_supports.find(
          (payment_support) =>
            String(paymentSupportBeforeUpdate._id) ===
              String(payment_support._id) &&
            paymentSupportBeforeUpdate.iban &&
            payment_support.iban !== paymentSupportBeforeUpdate.iban
        );

        // *************** if iban is different
        if (paymentSupportIbanData) {
          // *************** create iban history update
          await IbanHistoryUpdateModel.create({
            candidate_id: _id,
            iban: paymentSupportIbanData.iban,
            iban_before_update: paymentSupportBeforeUpdate.iban,
            user_who_update_id: userId,
            financial_support_first_name: paymentSupportIbanData.name,
            financial_support_last_name: paymentSupportIbanData.family_name,
          });
        }
      }
    }

    // *************** if iban in payment supports is empty from input, create history iban deleted
    if (
      candidateBeforeUpdate &&
      candidateBeforeUpdate.parents &&
      candidateBeforeUpdate.parents.length &&
      candidate_input.parents &&
      candidate_input.parents.length
    ) {
      // *************** loop per parents before update
      for (const parentBeforeUpdate of candidateBeforeUpdate.parents) {
        // *************** check if iban parents is different from input
        let parentIbanData = candidate_input.parents.find(
          (parent) =>
            String(parentBeforeUpdate._id) === String(parent._id) &&
            parentBeforeUpdate.iban &&
            parent.iban !== parentBeforeUpdate.iban
        );

        // *************** if parent data iban different
        if (parentIbanData) {
          // *************** create iban history update
          await IbanHistoryUpdateModel.create({
            candidate_id: _id,
            iban: parentIbanData.iban,
            iban_before_update: parentBeforeUpdate.iban,
            user_who_update_id: userId,
            financial_support_first_name: parentIbanData.name,
            financial_support_last_name: parentIbanData.family_name,
          });
        }
      }
    }
  }
}

export async function refactorCandidateInput(
  _id,
  candidate_input,
  oldCandidate
) {
  if (candidate_input.school) {
    candidate_input.school = String(candidate_input.school).toUpperCase();
  }
  if (candidate_input.campus) {
    candidate_input.campus = String(candidate_input.campus).toUpperCase();
  }

  if (candidate_input.civility) {
    if (candidate_input.civility === "neutral") {
      candidate_input.sex = "N";
    } else {
      candidate_input.sex = candidate_input.civility === "MR" ? "M" : "F";
    }
  }

  if (candidate_input.parents && candidate_input.parents.length) {
    for (let parent of candidate_input.parents) {
      if (parent.iban && parent.bic && parent.account_holder_name) {
        const ibanHistory = await IbanHistoryModel.create({
          candidate_id: _id,
          iban: parent.iban,
          bic: parent.bic,
          account_holder_name: parent.account_holder_name,
          financial_support_first_name: parent.name,
          financial_support_last_name: parent.family_name,
        });

        try {
          await CandidateUtility.validateIbanBicCandidate(
            parent.iban,
            parent.bic
          );
          await IbanHistoryModel.updateOne(
            { _id: ibanHistory._id },
            { $set: { message: "success" } }
          );
        } catch (error) {
          await IbanHistoryModel.updateOne(
            { _id: ibanHistory._id },
            { $set: { message: error } }
          );

          throw new ApolloError(error);
        }
      }
    }
  }

  if (candidate_input.tag_ids === null) {
    candidate_input.tag_ids = [];
  }

  // validate iban & bic candidate
  if (
    candidate_input.iban &&
    candidate_input.bic &&
    candidate_input.account_holder_name
  ) {
    const ibanHistory = await IbanHistoryModel.create({
      candidate_id: _id,
      iban: candidate_input.iban,
      bic: candidate_input.bic,
      account_holder_name: candidate_input.account_holder_name,
    });

    try {
      // *************** check iban input is valid
      await CandidateUtility.validateIbanBicCandidate(
        candidate_input.iban,
        candidate_input.bic
      );

      // *************** udpate the iban history with massage is success
      await IbanHistoryModel.updateOne(
        { _id: ibanHistory._id },
        { $set: { message: "success" } }
      );
    } catch (error) {
      // *************** udpate the iban history with massage is error
      await IbanHistoryModel.updateOne(
        { _id: ibanHistory._id },
        { $set: { message: error } }
      );

      throw new ApolloError(error);
    }
  }

  if (
    candidate_input.payment_supports &&
    candidate_input.payment_supports.length
  ) {
    for (let payment_support of candidate_input.payment_supports) {
      if (
        payment_support.iban &&
        payment_support.bic &&
        payment_support.account_holder_name
      ) {
        const ibanHistory = await IbanHistoryModel.create({
          candidate_id: _id,
          iban: payment_support.iban,
          bic: payment_support.bic,
          account_holder_name: payment_support.account_holder_name,
          financial_support_first_name: payment_support.name,
          financial_support_last_name: payment_support.family_name,
        });

        try {
          // *************** check iban input is valid
          await CandidateUtility.validateIbanBicCandidate(
            payment_support.iban,
            payment_support.bic
          );

          // *************** udpate the iban history with massage is success
          await IbanHistoryModel.updateOne(
            { _id: ibanHistory._id },
            { $set: { message: "success" } }
          );
        } catch (error) {
          // *************** udpate the iban history with massage is error
          await IbanHistoryModel.updateOne(
            { _id: ibanHistory._id },
            { $set: { message: error } }
          );

          throw new ApolloError(error);
        }
      }
    }
  }

  // ******************* check if unique_id is exist in legal representative, if exist, then use old representative, otherwise create new using UUID
  if (
    candidate_input.legal_representative &&
    !candidate_input.legal_representative.unique_id
  ) {
    candidate_input.legal_representative.unique_id =
      oldCandidate.legal_representative &&
      oldCandidate.legal_representative.unique_id
        ? oldCandidate.legal_representative.unique_id
        : common.create_UUID();
  }

  // ******************* check candidate if have civility not exist, then use parental link to add civility
  if (
    candidate_input.legal_representative &&
    !candidate_input.legal_representative.civility &&
    candidate_input.legal_representative.parental_link
  ) {
    const relations = ["father", "grandfather", "uncle"];
    const parentalLink =
      candidate_input.legal_representative &&
      candidate_input.legal_representative.parental_link
        ? candidate_input.legal_representative.parental_link
        : "";
    candidate_input.legal_representative.civility =
      parentalLink === "other"
        ? ""
        : relations.includes(parentalLink)
        ? "MR"
        : "MRS";
  }

  // ******************* make last name legal representative to uppercase
  if (
    candidate_input.legal_representative &&
    candidate_input.legal_representative.last_name
  ) {
    candidate_input.legal_representative.last_name =
      candidate_input.legal_representative.last_name.toUpperCase();
  }

  //failsafe if candidate finance no set up yet on form filling
  if (
    !candidate_input.finance &&
    !oldCandidate.finance &&
    oldCandidate.selected_payment_plan &&
    oldCandidate.selected_payment_plan.payment_mode_id
  ) {
    if (
      (candidate_input.payment_supports &&
        candidate_input.payment_supports.length) ||
      (oldCandidate.payment_supports && oldCandidate.payment_supports.length)
    ) {
      candidate_input.finance = "family";
    } else {
      candidate_input.finance = "my_self";
    }
  }
  return candidate_input;
}

export async function handleCheckingAlreadyRegisteredEmail(
  oldCandidate,
  candidate_input
) {
  // ************** add condition if candidate old email is different from input and candidate is registered
  if (
    oldCandidate &&
    oldCandidate.user_id &&
    oldCandidate.candidate_admission_status &&
    oldCandidate.candidate_admission_status === "registered" &&
    candidate_input &&
    ((oldCandidate.email &&
      candidate_input.email &&
      oldCandidate.email !== candidate_input.email) ||
      (!oldCandidate.email && candidate_input.email))
  ) {
    // ************** if different, then remove the recovery code in user
    await UserModel.updateOne(
      { _id: oldCandidate.user_id },
      {
        $set: {
          email: candidate_input.email,
          recovery_code: "",
        },
      },
      { new: true }
    );
    // ************** update candidate email so the notificatio can get user id based on new email instead of old email
    await CandidateModel.updateOne(
      { _id: oldCandidate._id },
      { $set: { email: candidate_input.email } }
    );

    // ************** send notif stud reg n1 for set the recovery code again
    await CandidateUtility.Send_STUD_REG_N1(oldCandidate._id, lang);
  }
}
