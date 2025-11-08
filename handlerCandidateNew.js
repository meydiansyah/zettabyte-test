export async function handleCandidateNew(
  _id,
  candidate_input,
  oldCandidate,
  updatedCandidate,
  is_from_admission_form,
  context,
  userId
) {
  // Oscar & hubspot update process
  let updatedCandidateNew = await CandidateModel.findById(_id);

  // Update student from candidate
  await CandidateUtility.updateStudentBaseOnCandidate(updatedCandidateNew);

  if (
    updatedCandidateNew.candidate_admission_status !==
    candidate_input.candidate_admission_status
  ) {
    delete candidate_input.candidate_admission_status;
  }

  //** remove field payment_supports._id if the value is null */
  if (
    candidate_input.payment_supports &&
    candidate_input.payment_supports.length
  ) {
    candidate_input.payment_supports.forEach((payment_support) => {
      if (payment_support._id === null) delete payment_support._id;
    });
  }

  if (
    oldCandidate.method_of_payment &&
    updatedCandidate.method_of_payment &&
    oldCandidate.method_of_payment !== updatedCandidate.method_of_payment &&
    updatedCandidate.intake_channel !== null &&
    updatedCandidate.method_of_payment !== "not_done" &&
    updatedCandidate.billing_id
  ) {
    await BillingModel.findByIdAndUpdate(updatedCandidate.billing_id, {
      $set: { payment_method: updatedCandidate.method_of_payment },
    });
    let user_id;
    if (userId) {
      user_id = userId;
    } else {
      user_id = updatedCandidate.user_id;
    }
    await BillingUtility.AddHistoryUpdateBilling(
      updatedCandidate.billing_id,
      "update_payment_method_down_payment",
      "UpdateCandidate",
      user_id
    );
  }
  let stepType;
  updatedCandidateNew = await CandidateModel.findByIdAndUpdate(
    _id,
    { $set: candidate_input },
    { new: true }
  );
  if (
    updatedCandidateNew.payment_method !== null &&
    ["done", "pending"].includes(updatedCandidateNew.payment)
  ) {
    stepType = "down_payment_mode";
  }
  if (updatedCandidateNew.signature === "done") {
    stepType = "step_with_signing_process";
  }
  if (updatedCandidateNew.is_admited === "done") {
    stepType = "summary";
  }
  if (updatedCandidateNew.method_of_payment === "done") {
    stepType = "modality_payment";
  }
  if (updatedCandidateNew.presonal_information === "done") {
    stepType = "question_and_field";
  }
  if (updatedCandidateNew.connection === "done") {
    stepType = "campus_validation";
  }
  if (stepType) {
    await CandidateModel.findByIdAndUpdate(_id, {
      $set: {
        last_form_updated: {
          step_type: stepType,
          date_updated: {
            date: moment.utc().format("DD/MM/YYYY"),
            time: moment.utc().format("HH:mm"),
          },
        },
      },
    });
  }
  // add validation for split payment

  if (
    updatedCandidateNew.readmission_status !== "readmission_table" &&
    updatedCandidateNew.signature === "done" &&
    updatedCandidateNew.signature !== oldCandidate.signature &&
    typeOfFormation &&
    typeOfFormation.type_of_formation === "classic"
  ) {
    if (updatedCandidateNew.payment === "done") {
      updatedCandidateNew = await CandidateModel.findByIdAndUpdate(
        _id,
        {
          $set: {
            candidate_admission_status: "registered",
            registered_at: {
              date: moment.utc().format("DD/MM/YYYY"),
              time: moment.utc().format("HH:mm"),
            },
          },
        },
        { new: true }
      );

      if (updatedCandidateNew.candidate_admission_status === "registered") {
        await CandidateUtility.addRegisteredCandidateAsStudent({
          candidate: updatedCandidateNew,
        });

        if (updatedCandidateNew.readmission_status !== "readmission_table") {
          await CandidateUtility.send_REGISTRATION_N7(updatedCandidateNew);
        }

        if (!updatedCandidateNew.is_registration_recorded) {
          await GeneralDashboardAdmissionUtility.recordCandidateRegistered(
            updatedCandidateNew,
            userId
          );
        }

        await CandidateHistoryUtility.createNewCandidateHistory(
          updatedCandidateNew.billing_id,
          updatedCandidateNew.user_id,
          "update_candidate_campus",
          `Candidate ${updatedCandidate._id} registered`
        );
      }
    }
  }

  /** compare field finance bettwen old and new one */
  if (
    candidate_input &&
    candidate_input.finance &&
    oldCandidate.finance !== candidate_input.finance
  ) {
    await CandidateUtility.ValidateFinanceGenerated(updatedCandidateNew);
    if (
      candidate_input &&
      candidate_input.finance &&
      candidate_input.finance === "family"
    ) {
      await BillingUtility.ValidateAndSplitPaymentCandidateFinancialSupport(
        updatedCandidateNew
      );
      await MasterTransactionUtilities.GenerateStudentBalanceFI(_id);
    } else if (
      candidate_input &&
      candidate_input.finance &&
      candidate_input.finance === "my_self"
    ) {
      await MasterTransactionUtilities.GenerateStudentBalanceFI(_id);
    } else if (
      candidate_input &&
      candidate_input.finance &&
      candidate_input.finance === "discount"
    ) {
      if (typeOfFormation && typeOfFormation.type_of_formation === "classic") {
        await MasterTransactionUtilities.GenerateStudentBalanceFI(_id);
      }
    }
  }

  //update fs on billing
  if (updatedCandidateNew && updatedCandidateNew.payment_supports.length) {
    await BillingUtility.updateFinancialSupportBilling(updatedCandidateNew);
  }

  // ******** call function GenerateStudentBalance if candidate registered
  if (
    candidate_input.candidate_admission_status &&
    oldCandidate.candidate_admission_status !== "registered" &&
    updatedCandidateNew.candidate_admission_status === "registered"
  ) {
    // ******** add form process to param,if there's any
    if (updatedCandidateNew.admission_process_id) {
      await MasterTransactionUtilities.GenerateStudentBalance(
        _id,
        updatedCandidateNew.admission_process_id,
        true
      );
    } else {
      await MasterTransactionUtilities.GenerateStudentBalance(_id);
    }
  }

  if (
    (candidate_input.candidate_admission_status &&
      oldCandidate.candidate_admission_status !== "registered" &&
      updatedCandidateNew.candidate_admission_status === "registered") ||
    (candidate_input.candidate_admission_status &&
      oldCandidate.candidate_admission_status !== "resigned" &&
      updatedCandidateNew.candidate_admission_status === "resigned") ||
    (candidate_input.candidate_admission_status &&
      oldCandidate.candidate_admission_status !== "resigned_after_engaged" &&
      updatedCandidateNew.candidate_admission_status ===
        "resigned_after_engaged") ||
    (candidate_input.candidate_admission_status &&
      oldCandidate.candidate_admission_status !== "resigned_after_registered" &&
      updatedCandidateNew.candidate_admission_status ===
        "resigned_after_registered") ||
    (candidate_input.candidate_admission_status &&
      oldCandidate.candidate_admission_status !== "admitted" &&
      updatedCandidateNew.candidate_admission_status === "admitted") ||
    (candidate_input.candidate_admission_status &&
      oldCandidate.candidate_admission_status !== "admission_in_progress" &&
      updatedCandidateNew.candidate_admission_status ===
        "admission_in_progress")
  ) {
    if (updatedCandidateNew.oscar_campus_id) {
      await CandidateUtility.changeCandidateStatusInOscarCampus(
        updatedCandidateNew
      );
    } else if (
      updatedCandidateNew.hubspot_deal_id &&
      updatedCandidateNew.hubspot_contact_id
    ) {
      await CandidateUtility.updateCandidateStatusFromHubspot(
        updatedCandidateNew
      );
    }
  }

  if (
    candidate_input.candidate_admission_status &&
    candidate_input.candidate_admission_status !==
      oldCandidate.candidate_admission_status
  ) {
    await CandidateModel.findByIdAndUpdate(_id, {
      $push: {
        status_update_histories: {
          type: is_from_admission_form ? "platform" : "user",
          userId: is_from_admission_form ? undefined : context.userId,
          previous_status: oldCandidate.candidate_admission_status,
          next_status: candidate_input.candidate_admission_status,
          datetime: {
            date: moment.utc().format("DD/MM/YYYY"),
            time: moment.utc().format("HH:mm"),
          },
        },
      },
    });
  }

  // ******************* check if is_minor_student is true
  if (is_minor_student && is_minor_student === true) {
    // ******************* validattion to save emancipated minor document
    const rejectEmancipatedDoc = await DocumentModel.findOne({
      _id: oldCandidate.emancipated_document_proof_id,
    }).sort({ _id: -1 });
    if (
      (candidate_input.is_adult === false &&
        (!oldCandidate.is_adult || oldCandidate.is_adult === true) &&
        candidate_input.is_emancipated_minor === true &&
        (!oldCandidate.is_emancipated_minor ||
          oldCandidate.is_emancipated_minor === false)) ||
      (candidate_input.is_adult === oldCandidate.is_adult &&
        candidate_input.is_emancipated_minor ===
          oldCandidate.is_emancipated_minor &&
        rejectEmancipatedDoc &&
        rejectEmancipatedDoc.document_status === "rejected")
    ) {
      const emancipatedDoc = await DocumentModel.create({
        document_name:
          candidate_input &&
          candidate_input.emancipated_document_proof_original_name
            ? candidate_input.emancipated_document_proof_original_name
            : "",
        s3_file_name:
          candidate_input && candidate_input.emancipated_document_proof_name
            ? candidate_input.emancipated_document_proof_name
            : "",
        type_of_document: "emancipated_document_proof",
        document_generation_type: "emancipated_document",
        document_status: "validated",
        candidate_id: _id,
        program_id: updatedCandidateNew.intake_channel,
      });

      // ******************* update candidate to save emancipated doc proof
      if (emancipatedDoc) {
        updatedCandidateNew = await CandidateModel.findByIdAndUpdate(
          updatedCandidateNew._id,
          {
            $set: {
              emancipated_document_proof_id: emancipatedDoc._id,
            },
          },
          {
            new: true,
          }
        );

        // ******************* soft deleted rejected document if candidate have same program
        if (rejectEmancipatedDoc) {
          await DocumentModel.findByIdAndUpdate(
            {
              _id: rejectEmancipatedDoc._id,
              candidate_id: _id,
              program_id: updatedCandidateNew.intake_channel,
              type_of_document: "emancipated_document_proof",
              document_status: "rejected",
            },
            {
              $set: {
                status: "deleted",
              },
            },
            {
              new: true,
            }
          );
        }
      }
    }
  }

  // ******************* check if is_minor_student is false
  if (!is_minor_student && is_minor_student === false) {
    if (
      !candidate_input.is_adult &&
      candidate_input.is_adult === false &&
      oldCandidate.is_adult !== false &&
      !candidate_input.is_emancipated_minor &&
      candidate_input.is_emancipated_minor === false &&
      oldCandidate.is_emancipated_minor !== false
    ) {
      // ******************* send notif Minor_Student_N3
      await CandidateUtility.send_Minor_Student_N3(_id, lang);

      // ******************* update candidate personal information to legal_representative
      updatedCandidateNew = await CandidateModel.findByIdAndUpdate(
        updatedCandidateNew._id,
        {
          $set: {
            personal_information: "legal_representative",
          },
        }
      );

      // ******************* validation if email in legal representative is same or not with candidate email
      if (
        candidate_input.legal_representative &&
        candidate_input.legal_representative.email === updatedCandidateNew.email
      ) {
        throw new Error(
          "legal representative cannot have same email with candidate"
        );
      }

      // ******************* update candidate to add legal representative
      const relations = ["father", "grandfather", "uncle"];
      const parentalLink =
        candidate_input.legal_representative &&
        candidate_input.legal_representative.parental_link
          ? candidate_input.legal_representative.parental_link
          : "";
      const civilityParentalLink =
        parentalLink === "other"
          ? ""
          : relations.includes(parentalLink)
          ? "MR"
          : "MRS";

      // ******************* update candidate to add legal representative
      updatedCandidateNew = await CandidateModel.findByIdAndUpdate(
        updatedCandidateNew._id,
        {
          $set: {
            legal_representative: {
              unique_id: candidate_input.legal_representative.unique_id,
              civility:
                candidate_input.legal_representative &&
                candidate_input.legal_representative.civility
                  ? candidate_input.legal_representative.civility
                  : "",
              first_name:
                candidate_input.legal_representative &&
                candidate_input.legal_representative.first_name
                  ? candidate_input.legal_representative.first_name
                  : "",
              last_name:
                candidate_input.legal_representative &&
                candidate_input.legal_representative.last_name
                  ? candidate_input.legal_representative.last_name
                  : "",
              email:
                candidate_input.legal_representative &&
                candidate_input.legal_representative.email
                  ? candidate_input.legal_representative.email
                  : "",
              phone_number:
                candidate_input.legal_representative &&
                candidate_input.legal_representative.phone_number
                  ? candidate_input.legal_representative.phone_number
                  : "",
              parental_link:
                candidate_input.legal_representative &&
                candidate_input.legal_representative.parental_link
                  ? candidate_input.legal_representative.parental_link
                  : "",
              address:
                candidate_input.legal_representative &&
                candidate_input.legal_representative.address
                  ? candidate_input.legal_representative.address
                  : "",
              postal_code:
                candidate_input.legal_representative &&
                candidate_input.legal_representative.postal_code
                  ? candidate_input.legal_representative.postal_code
                  : "",
              city:
                candidate_input.legal_representative &&
                candidate_input.legal_representative.city
                  ? candidate_input.legal_representative.city
                  : "",
            },
          },
        },
        {
          new: true,
        }
      );
    }
  }

  // *************** call util GenerateBillingExportControllingReport
  BillingUtility.GenerateBillingExportControllingReport(
    updatedCandidateNew._id
  );
  return updatedCandidateNew;
}
