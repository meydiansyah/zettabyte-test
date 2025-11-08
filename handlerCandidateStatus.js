export default async function handlerCandidateStatus(
  _id,
  candidate_input,
  updatedCandidate,
  oldCandidate,
  typeOfFormation,
  continuousTypeOfFormation
) {
  if (
    updatedCandidate.candidate_admission_status &&
    oldCandidate.candidate_admission_status !== "engaged" &&
    updatedCandidate.candidate_admission_status === "engaged" &&
    typeOfFormation &&
    (!continuousTypeOfFormation.includes(typeOfFormation.type_of_formation) ||
      oldCandidate.readmission_status !== "readmission_table")
  ) {
    if (updatedCandidate.registration_profile) {
      const profileRateCandidate = await ProfileRateModel.findById(
        mongoose.Types.ObjectId(updatedCandidate.registration_profile)
      );
      if (
        profileRateCandidate &&
        profileRateCandidate.is_down_payment === "no"
      ) {
        await CandidateModel.findByIdAndUpdate(mongoose.Types.ObjectId(_id), {
          $set: {
            candidate_admission_status: "registered",
            registered_at: {
              date: moment.utc().format("DD/MM/YYYY"),
              time: moment.utc().format("HH:mm"),
            },
          },
        });
      }
    }
    await CandidateModel.updateOne(
      { _id },
      {
        $set: {
          candidate_sign_date: {
            date: moment.utc().format("DD/MM/YYYY"),
            time: moment.utc().format("HH:mm"),
          },
        },
      }
    );

    if (!oldCandidate.readmission_status) {
      await CandidateUtility.send_FORM_N1(updatedCandidate, lang);
    }
  }

  if (
    candidate_input.candidate_admission_status &&
    oldCandidate.candidate_admission_status !== "resigned" &&
    updatedCandidate.candidate_admission_status === "resigned"
  ) {
    await CandidateModel.findByIdAndUpdate(updatedCandidate._id, {
      $set: {
        resigned_at: {
          date: moment.utc().format("DD/MM/YYYY"),
          time: moment.utc().format("HH:mm"),
        },
      },
    });
  }

  if (
    candidate_input.candidate_admission_status &&
    oldCandidate.candidate_admission_status !== "resigned_after_engaged" &&
    updatedCandidate.candidate_admission_status === "resigned_after_engaged"
  ) {
    await CandidateModel.findByIdAndUpdate(updatedCandidate._id, {
      $set: {
        resigned_after_engaged_at: {
          date: moment.utc().format("DD/MM/YYYY"),
          time: moment.utc().format("HH:mm"),
        },
      },
    });
  }

  if (
    candidate_input.candidate_admission_status &&
    oldCandidate.candidate_admission_status !== "resigned_after_registered" &&
    updatedCandidate.candidate_admission_status === "resigned_after_registered"
  ) {
    await CandidateModel.findByIdAndUpdate(updatedCandidate._id, {
      $set: {
        resigned_after_registered_at: {
          date: moment.utc().format("DD/MM/YYYY"),
          time: moment.utc().format("HH:mm"),
        },
      },
    });

    const studentData = await StudentModel.findOne({
      candidate_id: updatedCandidate._id,
    });

    // update other mails on microsoft account
    if (studentData.microsoft_email && studentData.microsoft_email !== "") {
      let payload = {
        accountEnabled: false,
        mail: studentData.school_mail,
        givenName: studentData.first_name,
        surname: studentData.last_name,
        otherMails: [studentData.email],
        userPrincipalName: studentData.microsoft_email,
      };

      try {
        // temporary comment wait for new token production domain
        // await microsoftService.updateMicrosoftUser(payload)
      } catch (error) {
        // log error
        console.log(error);
      }
    }

    //****** Make CVEC form as closed if have status not started on step status if update candidate admission status from registered to resigned_after_registered*/
    if (
      oldCandidate.candidate_admission_status === "registered" &&
      oldCandidate.cvec_form_process_id
    ) {
      const candidateAdmissionDoc = await FormProcessModel.findById(
        oldCandidate.cvec_form_process_id
      )
        .select("steps")
        .populate([{ path: "steps" }])
        .lean();
      if (
        candidateAdmissionDoc &&
        candidateAdmissionDoc.steps &&
        candidateAdmissionDoc.steps.length
      ) {
        const findInProgressStep = candidateAdmissionDoc.steps.findIndex(
          (step) => step.step_status === "not_started"
        );
        if (findInProgressStep > -1)
          await FormProcessModel.findByIdAndUpdate(
            oldCandidate.cvec_form_process_id,
            { $set: { is_form_closed: true } }
          );
        await CandidateModel.findByIdAndUpdate(oldCandidate._id, {
          $set: {
            cvec_form_process_id: undefined,
            closed_cvec_form_process_id: oldCandidate.cvec_form_process_id,
          },
        });
      }
    }

    //************* Make Admission document form as closed if have status not started on step if update candidate admission status from registered to resigned_after_registered*/
    if (
      oldCandidate.candidate_admission_status === "registered" &&
      oldCandidate.admission_document_process_id
    ) {
      const candidateAdmissionDoc = await FormProcessModel.findById(
        oldCandidate.admission_document_process_id
      )
        .select("steps")
        .populate([{ path: "steps" }])
        .lean();
      if (
        candidateAdmissionDoc &&
        candidateAdmissionDoc.steps &&
        candidateAdmissionDoc.steps.length
      ) {
        const findInProgressStep = candidateAdmissionDoc.steps.findIndex(
          (step) => step.step_status === "not_started"
        );
        if (findInProgressStep > -1)
          await FormProcessModel.findByIdAndUpdate(
            oldCandidate.admission_document_process_id,
            { $set: { is_form_closed: true } }
          );
        await CandidateModel.findByIdAndUpdate(oldCandidate._id, {
          $set: {
            admission_document_process_id: undefined,
            closed_admission_document_process_id:
              oldCandidate.admission_document_process_id,
          },
        });
      }
    }
  }

  if (
    candidate_input.program_confirmed &&
    oldCandidate.program_confirmed !== "request_transfer" &&
    updatedCandidate.program_confirmed === "request_transfer"
  ) {
    await CandidateUtility.send_Transfer_N5(_id, new_desired_program, lang);
    await CandidateUtility.send_Transfer_N6(_id, new_desired_program, lang);
  }

  if (
    candidate_input.candidate_admission_status &&
    oldCandidate.candidate_admission_status !== "report_inscription" &&
    updatedCandidate.candidate_admission_status === "report_inscription"
  ) {
    await CandidateUtility.refundTransanctionHistoryOfCandidate(
      oldCandidate,
      updatedCandidate,
      userId
    );
    await CandidateModel.findByIdAndUpdate(_id, {
      $set: {
        inscription_at: {
          date: moment.utc().format("DD/MM/YYYY"),
          time: moment.utc().format("HH:mm"),
        },
      },
    });
    await CandidateUtility.send_StudentCard_N1(updatedCandidate, lang);
  }

  // Generate date for field bill_validated_at if candidate_admission_status change to bill_validated

  if (
    oldCandidate.candidate_admission_status !== "bill_validated" &&
    updatedCandidate.candidate_admission_status === "bill_validated"
  ) {
    await CandidateModel.findByIdAndUpdate(_id, {
      $set: {
        bill_validated_at: {
          date: moment.utc().format("DD/MM/YYYY"),
          time: moment.utc().format("HH:mm"),
        },
      },
    });
  }

  // Generate date for field financement_validated_at if candidate_admission_status change to financement_validated
  if (
    oldCandidate.candidate_admission_status !== "financement_validated" &&
    updatedCandidate.candidate_admission_status === "financement_validated"
  ) {
    await CandidateModel.findByIdAndUpdate(_id, {
      $set: {
        financement_validated_at: {
          date: moment.utc().format("DD/MM/YYYY"),
          time: moment.utc().format("HH:mm"),
        },
      },
    });
  }

  // Generate date for field mission_card_validated if candidate_admission_status change to mission_card_validated

  if (
    oldCandidate.candidate_admission_status !== "mission_card_validated" &&
    updatedCandidate.candidate_admission_status === "mission_card_validated"
  ) {
    await CandidateModel.findByIdAndUpdate(_id, {
      $set: {
        mission_card_validated_at: {
          date: moment.utc().format("DD/MM/YYYY"),
          time: moment.utc().format("HH:mm"),
        },
      },
    });
  }

  if (
    oldCandidate.candidate_admission_status !== "in_scholarship" &&
    updatedCandidate.candidate_admission_status === "in_scholarship"
  ) {
    await CandidateModel.findByIdAndUpdate(_id, {
      $set: {
        in_scholarship_at: {
          date: moment.utc().format("DD/MM/YYYY"),
          time: moment.utc().format("HH:mm"),
        },
      },
    });
  }

  if (
    oldCandidate.candidate_admission_status !==
      "resignation_missing_prerequisites" &&
    updatedCandidate.candidate_admission_status ===
      "resignation_missing_prerequisites"
  ) {
    await CandidateModel.findByIdAndUpdate(_id, {
      $set: {
        resignation_missing_prerequisites_at: {
          date: moment.utc().format("DD/MM/YYYY"),
          time: moment.utc().format("HH:mm"),
        },
      },
    });
  }
}
