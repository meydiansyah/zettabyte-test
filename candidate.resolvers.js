// Start refactoring the code
// Separate by the function

const middleware = require("./middleware");
const handler = require("./handler");
const handlerCandidateNew = require("./handlerCandidateNew");
const validation = require("./validation");
const { handlerCvecNumber } = require("./handlerCvecNumber");
const { default: handlerCandidateStatus } = require("./handlerCandidateStatus");

async function UpdateCandidate(
  parent,
  {
    _id,
    candidate_input,
    lang,
    new_desired_program,
    is_from_admission_form,
    is_prevent_resend_notif,
    is_save_identity_student,
    is_minor_student,
  },
  context
) {
  // START REFACTOR Get the identity of userId
  const userId = middleware.getIdentity(context);

  // END REFACTOR Get the identity of userId

  const oldCandidate = await CandidateModel.findById(_id);

  if (!userId) userId = oldCandidate.user_id; //in case this mutation called without auth token

  // START REFACTORE THE CANDIDATE INPUTS
  await handler.refactorCandidateInput(_id, candidate_input, oldCandidate);

  // START CHECKING CANDIDATE BEFORE UPDATE
  await handler.beforeUpdateCandidate(_id, candidate_input, userId);

  let oldSelectedPaymentPlanData = JSON.parse(
    JSON.stringify(oldCandidate.selected_payment_plan)
  );
  oldSelectedPaymentPlanData.payment_date =
    oldSelectedPaymentPlanData.payment_date.map((term) => {
      delete term._id;
      return term;
    });

  // START CHECKING NEW REGISTERED EMAIL
  await handler.handleCheckingAlreadyRegisteredEmail(
    oldCandidate,
    candidate_input
  );

  // REFACTOR VALIDATION PAYMENT ALREADY SELECTED
  validation.paymentAlreadySelected(
    candidate_input,
    oldSelectedPaymentPlanData
  );

  if (!oldCandidate.admission_process_id) {
    if (
      is_from_admission_form ||
      (candidate_input.payment_method &&
        candidate_input.payment_method !== oldCandidate.payment_method)
    ) {
      await CandidateUtility.validateCandidateInput(
        candidate_input,
        oldCandidate
      );

      if (
        [
          "registered",
          "engaged",
          "resigned_after_engaged",
          "resigned_after_registered",
        ].includes(oldCandidate.candidate_admission_status)
      ) {
        const current_step = await CandidateUtility.getCandidateCurrentStep(
          oldCandidate
        );
        if (
          !candidate_input.payment_method &&
          current_step !== "down_payment"
        ) {
          throw new ApolloError(
            "Cannot edit data, candidate already signed school contract!"
          );
        }
      }
    }
  }

  // START REFACTOR CHECKING REGISTER/RESIGN the candidate
  const resignStatus = [
    "resigned",
    "resigned_after_engaged",
    "resigned_after_registered",
    "resign_after_school_begins",
    "resignation_missing_prerequisites",
  ];

  const isOldCandidateRegistered =
    oldCandidate.candidate_admission_status === "registered";
  const isOldCandidateResigned = resignStatus.includes(
    oldCandidate.candidate_admission_status
  );
  const isCandidateResigned = resignStatus.includes(
    candidate_input.candidate_admission_status
  );
  const isCandidateRegistered =
    candidate_input.candidate_admission_status === "registered";

  if (candidate_input.candidate_admission_status) {
    if (isOldCandidateRegistered && isCandidateResigned) {
      const candidateFound = await CandidateModel.findById(oldCandidate._id)
        .select("student_id")
        .lean();
      const otherCandidateSameStudent = await CandidateModel.find({
        student_id: candidateFound.student_id,
      })
        .select("_id")
        .lean();

      let candidateIds = [];
      if (otherCandidateSameStudent.length === 0) {
        candidateIds.push(oldCandidate._id);
      } else {
        otherCandidateSameStudent.map((candidateId) =>
          candidateIds.push(candidateId._id)
        );
      }

      await CandidateModel.updateMany(
        { _id: { $in: candidateIds }, readmission_status: "assignment_table" },
        {
          $set: {
            is_student_resigned: true,
          },
        }
      );
    }

    if (isCandidateRegistered && isOldCandidateResigned) {
      const candidateFound = await CandidateModel.findById(oldCandidate._id)
        .select("student_id")
        .lean();
      const otherCandidateSameStudent = await CandidateModel.find({
        student_id: candidateFound.student_id,
      })
        .select("_id")
        .lean();

      let candidateIds = [];
      if (otherCandidateSameStudent.length === 0) {
        candidateIds.push(oldCandidate._id);
      } else {
        otherCandidateSameStudent.map((candidateId) =>
          candidateIds.push(candidateId._id)
        );
      }

      await CandidateModel.updateMany(
        { _id: { $in: candidateIds }, readmission_status: "assignment_table" },
        {
          $set: {
            is_student_resigned: false,
          },
        }
      );
    }
  }
  // END REFACTOR CHECKING REGISTER/RESIGN the candidate

  // start process change step status for continuous fomation student
  const typeOfFormation = await TypeOfFormationModel.findById(
    oldCandidate.type_of_formation_id
  );
  const continuousTypeOfFormation = [
    "continuous",
    "continuous_total_funding",
    "continuous_partial_funding",
    "continuous_personal_funding",
    "continuous_contract_pro",
  ];
  let admissionProcess = null;

  if (oldCandidate.admission_process_id) {
    // admissionProcess = await StudentAdmissionProcessModel.findById(oldCandidate.admission_process_id)
    admissionProcess = await FormProcessModel.findById(
      oldCandidate.admission_process_id
    )
      .populate([
        {
          path: "steps form_builder_id",
          populate: {
            path: "steps",
          },
        },
        {
          path: "candidate_id",
          populate: {
            path: "continuous_formation_manager_id",
          },
        },
      ])
      .exec();
    // handle input payment_method cash to update step down payment mode
    if (candidate_input.payment_method === "cash") {
      if (
        admissionProcess &&
        admissionProcess.steps &&
        admissionProcess.steps.length
      ) {
        const downPaymentStep = admissionProcess.steps.find(
          (step) => step.step_type === "down_payment_mode"
        );
        if (downPaymentStep) {
          // await StudentAdmissionProcessStepModel.findByIdAndUpdate(downPaymentStep._id, { $set: { step_status: 'accept' } });
          await FormProcessStepModel.findByIdAndUpdate(downPaymentStep._id, {
            $set: { step_status: "accept" },
          });
          await CandidateUtility.updateCandidateAdmissionStatusFromAdmissionProcessStep(
            _id,
            downPaymentStep._id,
            context.userId,
            lang
          );
          await StudentAdmissionProcessUtilities.validateStatusStepFinalMessage(
            admissionProcess._id
          );
        }
      }
    }
  }

  // process to accept step down_payment_mode
  // Accept step down_payment_mode if FE send payment 'no_down_payment'
  if (
    (typeOfFormation &&
      (continuousTypeOfFormation.includes(typeOfFormation.type_of_formation) ||
        oldCandidate.readmission_status === "readmission_table") &&
      candidate_input.payment_method &&
      candidate_input.payment_method !== oldCandidate.payment_method &&
      !["credit_card", "sepa", "transfer", "check", "bank"].includes(
        candidate_input.payment_method
      )) ||
    candidate_input.payment === "no_down_payment"
  ) {
    if (
      admissionProcess &&
      admissionProcess.steps &&
      admissionProcess.steps.length
    ) {
      const downPaymentStep = admissionProcess.steps.find(
        (step) => step.step_type === "down_payment_mode"
      );
      if (downPaymentStep) {
        // await StudentAdmissionProcessStepModel.findByIdAndUpdate(downPaymentStep._id, { $set: { step_status: 'accept' } });
        await FormProcessStepModel.findByIdAndUpdate(downPaymentStep._id, {
          $set: { step_status: "accept" },
        });
        await CandidateUtility.updateCandidateAdmissionStatusFromAdmissionProcessStep(
          _id,
          downPaymentStep._id,
          context.userId,
          lang
        );
        // ******************* process candidate to register if its type FI
        if (typeOfFormation.type_of_formation === "classic") {
          await CandidateUtility.proceedRegisteredStudent(_id, lang);
        }
      }
    }
  }

  // process to accept step campus_validation
  if (
    typeOfFormation &&
    (continuousTypeOfFormation.includes(typeOfFormation.type_of_formation) ||
      oldCandidate.readmission_status === "readmission_table") &&
    candidate_input.program_confirmed &&
    candidate_input.program_confirmed === "done"
  ) {
    if (
      admissionProcess &&
      admissionProcess.steps &&
      admissionProcess.steps.length
    ) {
      const campusStep = admissionProcess.steps.find(
        (step) => step.step_type === "campus_validation"
      );
      if (campusStep) {
        // await StudentAdmissionProcessStepModel.findByIdAndUpdate(campusStep._id, { $set: { step_status: 'accept' } });
        await FormProcessStepModel.findByIdAndUpdate(campusStep._id, {
          $set: { step_status: "accept" },
        });
        await CandidateUtility.updateCandidateAdmissionStatusFromAdmissionProcessStep(
          _id,
          campusStep._id,
          context.userId,
          lang
        );
      }
    }
  }
  const nowTime = moment.utc();

  // process to accept step school contract
  if (
    typeOfFormation &&
    (continuousTypeOfFormation.includes(typeOfFormation.type_of_formation) ||
      oldCandidate.readmission_status === "readmission_table") &&
    candidate_input.signature &&
    candidate_input.signature === "done"
  ) {
    if (
      admissionProcess &&
      admissionProcess.steps &&
      admissionProcess.steps.length
    ) {
      const summaryStep = admissionProcess.steps.find(
        (step) => step.step_type === "summary"
      );
      if (summaryStep) {
        // await StudentAdmissionProcessStepModel.findByIdAndUpdate(summaryStep._id, { $set: { step_status: 'accept' } }, { new: true });
        await FormProcessStepModel.findByIdAndUpdate(
          summaryStep._id,
          { $set: { step_status: "accept" } },
          { new: true }
        );
        await CandidateUtility.updateCandidateAdmissionStatusFromAdmissionProcessStep(
          _id,
          summaryStep._id,
          context.userId,
          lang
        );
        await FormProcessModel.findByIdAndUpdate(
          oldCandidate.admission_process_id,
          {
            $set: {
              signature_date: {
                date: nowTime.format("DD/MM/YYYY"),
                time: nowTime.format("HH:mm"),
              },
            },
          }
        );

        candidate_input.candidate_sign_date = {
          date: nowTime.format("DD/MM/YYYY"),
          time: nowTime.format("HH:mm"),
        };
        // Update Candidate summaryStep
        const summarySchoolPdf =
          await StudentAdmissionProcessUtility.generatePDFStep(
            _id,
            summaryStep._id,
            lang
          );
        candidate_input.school_contract_pdf_link = summarySchoolPdf;
      }
    }
  }

  if (
    candidate_input.payment_method &&
    ["check", "transfer"].includes(candidate_input.payment_method) &&
    oldCandidate.payment &&
    oldCandidate.payment === "not_authorized"
  ) {
    candidate_input.payment = "not_done";
  }

  if (
    oldCandidate.payment === "done" &&
    candidate_input.payment === "pending"
  ) {
    candidate_input.payment = oldCandidate.payment;
  }

  if (
    candidate_input.payment_method &&
    oldCandidate.payment_method === candidate_input.payment_method
  ) {
    candidate_input.payment = oldCandidate.payment;
  }
  if (
    candidate_input.finance &&
    oldCandidate.finance !== candidate_input.finance &&
    candidate_input.finance === "my_self"
  ) {
    // *************** is_save_identity_student are used in student card to not use iban validation when updating data in student card
    if (
      oldCandidate.method_of_payment === "sepa" &&
      !is_save_identity_student
    ) {
      if (
        !candidate_input.iban ||
        !candidate_input.bic ||
        !candidate_input.account_holder_name
      ) {
        throw new ApolloError("Answer of question is required");
      }
      const checkIban = await IbanHistoryModel.findOne({
        candidate_id: oldCandidate._id,
      })
        .sort({ _id: -1 })
        .lean();
      if (!checkIban || checkIban.message !== "success") {
        throw new ApolloError("IBAN not verified");
      }
    }
  }

  // *************** failsafe, empty parent if required data is null
  if (candidate_input.parents && candidate_input.parents.length) {
    const validParentsData = [];
    for (let i = 0; i < candidate_input.parents.length; i++) {
      // ******** separate valid and unvalid data
      if (
        candidate_input.parents[i].family_name &&
        candidate_input.parents[i].name &&
        candidate_input.parents[i].email
      ) {
        validParentsData.push(candidate_input.parents[i]);
      }
    }
    candidate_input.parents = validParentsData;
  }

  // *************** failsafe, empty payment support if required data is null
  if (
    candidate_input.payment_supports &&
    candidate_input.payment_supports.length
  ) {
    const validatedPaymentSupportsData = [];
    for (let i = 0; i < candidate_input.payment_supports.length; i++) {
      // ******** separate valid and unvalid data
      if (
        candidate_input.payment_supports[i].family_name &&
        candidate_input.payment_supports[i].name &&
        candidate_input.payment_supports[i].email
      ) {
        validatedPaymentSupportsData.push(candidate_input.payment_supports[i]);
      }
    }
    candidate_input.payment_supports = validatedPaymentSupportsData;
  }

  // ******************* Save history legal representative
  await CandidateUtility.SaveHistoryLegalRepresentative(
    candidate_input,
    _id,
    userId
  );

  // START REFACTOR HANDLER CVEC NUMBER
  //*********** When cvec_number or ine_number is updated from student card also update it to the cvec form to the cvec_number field and ine_number field of the question and field step
  await handlerCvecNumber(_id, candidate_input, oldCandidate);
  // END REFACTOR HENDLER CVEC NUMBER

  const updatedCandidate = await CandidateModel.findByIdAndUpdate(
    _id,
    { $set: candidate_input },
    { new: true }
  );

  // process to accept step scholarship fee
  let oldSelectedPaymentPlan = oldCandidate.selected_payment_plan;
  oldSelectedPaymentPlan.payment_date = oldSelectedPaymentPlan.payment_date.map(
    (term) => {
      delete term._id;
      return term;
    }
  );

  let oldScholarshipStep;
  if (
    candidate_input.selected_payment_plan &&
    typeof candidate_input.selected_payment_plan === "object"
  ) {
    if (
      JSON.stringify(oldSelectedPaymentPlan) !==
      JSON.stringify(candidate_input.selected_payment_plan)
    ) {
      /** Admission FC/Re-Admission */
      if (
        typeOfFormation &&
        (continuousTypeOfFormation.includes(
          typeOfFormation.type_of_formation
        ) ||
          oldCandidate.readmission_status === "readmission_table")
      ) {
        if (
          admissionProcess &&
          admissionProcess.steps &&
          admissionProcess.steps.length
        ) {
          oldScholarshipStep = admissionProcess.steps.find(
            (step) => step.step_type === "scholarship_fee"
          );
          if (oldScholarshipStep) {
            await FormProcessStepModel.findByIdAndUpdate(
              oldScholarshipStep._id,
              { $set: { step_status: "accept" } },
              { new: true }
            );
            await CandidateUtility.updateCandidateAdmissionStatusFromAdmissionProcessStep(
              _id,
              oldScholarshipStep._id,
              context.userId,
              lang
            );
          }
        }
      }

      /** Admission FI */
      if (
        typeOfFormation &&
        typeOfFormation.type_of_formation === "classic" &&
        !oldCandidate.readmission_status
      ) {
        let updateFinance = false;
        for (const [key, value] of Object.entries(
          candidate_input.selected_payment_plan
        )) {
          if (
            String(candidate_input.selected_payment_plan[key]) !==
            String(oldSelectedPaymentPlanData[key])
          ) {
            updateFinance = true;
          }
        }

        if (updateFinance) {
          await CandidateUtility.updateCandidateBilling(
            oldCandidate,
            updatedCandidate,
            context.userId
          );
        }
      }
    }
  }

  // Generate Billing if scholarship fee is accepted
  // const admissionProcessUpdated = await StudentAdmissionProcessModel.findById(updatedCandidate.admission_process_id)
  const admissionProcessUpdated = await FormProcessModel.findById(
    updatedCandidate.admission_process_id
  )
    .populate({ path: "steps" })
    .lean();
  if (
    admissionProcessUpdated &&
    admissionProcessUpdated.steps &&
    admissionProcessUpdated.steps.length
  ) {
    const scholarshipStep = admissionProcessUpdated.steps.find(
      (step) => step.step_type === "scholarship_fee"
    );
    if (
      typeOfFormation &&
      (continuousTypeOfFormation.includes(typeOfFormation.type_of_formation) ||
        oldCandidate.readmission_status === "readmission_table") &&
      scholarshipStep &&
      scholarshipStep.step_status === "accept" &&
      oldScholarshipStep &&
      oldScholarshipStep.step_status !== "accept"
    ) {
      await CandidateUtility.updateCandidateBilling(
        oldCandidate,
        updatedCandidate,
        context.userId
      );
    }
  }

  // update user data
  let userCandidate = await UserModel.findById(updatedCandidate.user_id);
  if (userCandidate) {
    userCandidate.user_addresses[0] = {
      address: updatedCandidate.address,
      postal_code: updatedCandidate.post_code,
      country: updatedCandidate.country,
      city: updatedCandidate.city,
      department: updatedCandidate.department,
      region: updatedCandidate.region,
    };
  }

  await UserModel.findByIdAndUpdate(updatedCandidate.user_id, {
    $set: {
      last_name: updatedCandidate.last_name,
      first_name: updatedCandidate.first_name,
      civility: updatedCandidate.civility,
      sex: updatedCandidate.civility === "neutral" ? "N" : updatedCandidate.sex,
      user_addresses:
        (userCandidate && userCandidate.user_addresses) || undefined,
      email: updatedCandidate.email,
      portable_phone: updatedCandidate.telephone,
      office_phone: updatedCandidate.fixed_phone,
    },
  });

  await CandidateHistoryUtility.createNewCandidateHistory(
    _id,
    userId,
    "update_candidate"
  );

  if (candidate_input.student_mentor_id && updatedCandidate.student_mentor_id) {
    await StudentModel.updateOne(
      { _id: updatedCandidate.student_mentor_id },
      { $set: { is_candidate_mentor: true } }
    );
  }

  const bulkUpdateCandidateQuery = [];
  let oldAdmissionMemberId;

  if (
    candidate_input.admission_member_id &&
    String(oldCandidate.admission_member_id) !==
      String(updatedCandidate.admission_member_id)
  ) {
    oldAdmissionMemberId = oldCandidate.admission_member_id;
    if (!userId) {
      await CandidateModel.updateOne({ _id }, { $set: oldCandidate });

      throw new AuthenticationError("Authorization header is missing");
    }

    bulkUpdateCandidateQuery.push(
      {
        updateOne: {
          filter: {
            _id,
            "admission_member_histories.admission_member_status": "active",
            "admission_member_histories.admission_member_id":
              mongoose.Types.ObjectId(oldCandidate.admission_member_id),
          },
          update: {
            $set: {
              "admission_member_histories.$.admission_member_status":
                "not_active",
              "admission_member_histories.$.deactivation_date ":
                nowTime.format("DD/MM/YYY"),
              "admission_member_histories.$.deactivation_time":
                nowTime.format("HH:mm"),
            },
          },
        },
      },
      {
        updateOne: {
          filter: { _id },
          update: {
            $push: {
              admission_member_histories: {
                admission_member_id: candidate_input.admission_member_id,
                activation_date: nowTime.format("DD/MM/YYYY"),
                activation_time: nowTime.format("HH:mm"),
              },
            },
          },
        },
      }
    );

    await CandidateHistoryUtility.createNewCandidateHistory(
      _id,
      userId,
      "update_candidate_admission_member",
      `Admission member updated from ${oldCandidate.admission_member_id} to ${updatedCandidate.admission_member_id}`
    );

    // *************** send to new admission member
    await CandidateUtility.send_CANDIDATE_N2(
      [updatedCandidate],
      lang,
      userId,
      [null, ""].includes(oldCandidate.admission_member_id)
    );

    if (oldCandidate.admission_member_id) {
      // *************** send to old admission member
      await CandidateUtility.send_CANDIDATE_N6([oldCandidate], lang, userId);
    }
  }

  if (
    candidate_input.student_mentor_id &&
    String(oldCandidate.student_mentor_id) !==
      String(updatedCandidate.student_mentor_id)
  ) {
    if (!userId) {
      await CandidateModel.updateOne({ _id }, { $set: oldCandidate });

      throw new AuthenticationError("Authorization header is missing");
    }

    bulkUpdateCandidateQuery.push(
      {
        updateOne: {
          filter: {
            _id,
            "student_mentor_histories.student_mentor_status": "active",
            "student_mentor_histories.student_mentor_id":
              mongoose.Types.ObjectId(oldCandidate.student_mentor_id),
          },
          update: {
            $set: {
              "student_mentor_histories.$.student_mentor_status": "not_active",
              "student_mentor_histories.$.deactivation_date":
                nowTime.format("DD/MM/YYY"),
              "student_mentor_histories.$.deactivation_time":
                nowTime.format("HH:mm"),
            },
          },
        },
      },
      {
        updateOne: {
          filter: { _id },
          update: {
            $push: {
              student_mentor_histories: {
                student_mentor_id: candidate_input.student_mentor_id,
                activation_date: nowTime.format("DD/MM/YYYY"),
                activation_time: nowTime.format("HH:mm"),
              },
            },
          },
        },
      }
    );

    await CandidateHistoryUtility.createNewCandidateHistory(
      _id,
      userId,
      "update_candidate_student_mentor_id",
      `Student mentor updated from ${oldCandidate.student_mentor_id} to ${updatedCandidate.student_mentor_id}`
    );

    if (oldCandidate.student_mentor_id) {
      // *************** send to old mentor
      await CandidateUtility.send_CANDIDATE_N4([oldCandidate], lang, userId);
    }

    // *************** send to new mentor
    await CandidateUtility.send_CANDIDATE_N3([updatedCandidate], lang, userId);
    // *************** send to student
    await CandidateUtility.send_CANDIDATE_N5([updatedCandidate], lang, userId);
  }

  if (
    candidate_input.campus &&
    String(oldCandidate.campus) !== String(updatedCandidate.campus)
  ) {
    if (!userId) {
      await CandidateModel.updateOne({ _id }, { $set: oldCandidate });

      throw new AuthenticationError("Authorization header is missing");
    }

    await CandidateModel.updateOne(
      { _id },
      { $set: { campus: oldCandidate.campus } }
    );

    bulkUpdateCandidateQuery.push({
      updateOne: {
        filter: {
          _id,
          campus_histories: {
            $not: {
              $elemMatch: {
                campus: candidate_input.campus,
                campus_status: "pending",
              },
            },
          },
        },
        update: {
          $push: {
            campus_histories: {
              campus: candidate_input.campus,
              campus_status: "pending",
            },
          },
        },
      },
    });

    await CandidateHistoryUtility.createNewCandidateHistory(
      _id,
      userId,
      "update_candidate_campus",
      `Campus updated from ${oldCandidate.campus} to ${updatedCandidate.campus}`
    );
  }

  if (
    candidate_input.engagement_level &&
    oldCandidate.engagement_level !== "registered" &&
    updatedCandidate.engagement_level === "registered"
  ) {
    await CandidateUtility.addRegisteredCandidateAsStudent({
      candidate: updatedCandidate,
      isSentStudRegN1: false,
      lang,
    });

    if (
      oldCandidate.candidate_admission_status !== "resign_after_school_begins"
    )
      await CandidateUtility.send_REGISTRATION_N3(updatedCandidate);

    if (!updatedCandidate.is_registration_recorded) {
      await GeneralDashboardAdmissionUtility.recordCandidateRegistered(
        updatedCandidate,
        userId
      );
    }

    await CandidateHistoryUtility.createNewCandidateHistory(
      _id,
      userId,
      "update_candidate_campus",
      `Candidate ${updatedCandidate._id} registered`
    );
  }

  if (
    candidate_input.candidate_admission_status &&
    oldCandidate.candidate_admission_status !== "registered" &&
    updatedCandidate.candidate_admission_status === "registered"
  ) {
    await CandidateUtility.addRegisteredCandidateAsStudent({
      candidate: updatedCandidate,
      lang,
    });

    // *************** Create next candidate for assignment
    const countDocs = await CandidateModel.countDocuments({
      program_status: "active",
      $or: [
        { _id: updatedCandidate._id },
        { email: updatedCandidate.email },
        { user_id: updatedCandidate.user_id },
      ],
    });

    // *************** If there are no student active for this candidate
    //**************** RA_EDH_0188 Keep create readmission assignment student if not exist in assigment table
    const checkResult = await CandidateUtility.CheckCandidateExistInReadmission(
      updatedCandidate
    );
    if (!checkResult) {
      const scholarSeason = await ScholarSeasonModel.findById(
        updatedCandidate.scholar_season
      ).lean();
      if (scholarSeason) {
        const startDate = moment(scholarSeason.from.date_utc, "DD/MM/YYYY");
        const finishDate = moment(scholarSeason.to.date_utc, "DD/MM/YYYY");
        const today = moment().utc();

        if (
          today.isSameOrAfter(startDate) &&
          today.isSameOrBefore(finishDate)
        ) {
          await CandidateModel.findByIdAndUpdate(updatedCandidate._id, {
            $set: { program_status: "active" },
          });
        }
      }
      await CandidateUtility.createNextCandidateData(updatedCandidate);
    }

    //********** Prevention to check and create whether its already created data in assignment table after registered
    await CandidateUtility.checkAndCreateCandidateAssignmentTable(
      updatedCandidate._id
    );

    // Send REGISTRATION_N7 only when type of formation is initial
    if (
      typeOfFormation &&
      !continuousTypeOfFormation.includes(typeOfFormation.type_of_formation) &&
      updatedCandidate.readmission_status !== "readmission_table"
    ) {
      await CandidateUtility.send_REGISTRATION_N7(
        updatedCandidate,
        lang,
        is_prevent_resend_notif
      );
    } else if (updatedCandidate.readmission_status === "readmission_table") {
      // ************** Send READ_REG_N7 when student readmission
      await CandidateUtility.send_READ_REG_N7(
        updatedCandidate,
        lang,
        is_prevent_resend_notif
      );
    }

    await CandidateModel.findByIdAndUpdate(updatedCandidate._id, {
      $set: {
        registered_at: {
          date: moment.utc().format("DD/MM/YYYY"),
          time: moment.utc().format("HH:mm"),
        },
      },
    });

    if (!updatedCandidate.is_registration_recorded) {
      await GeneralDashboardAdmissionUtility.recordCandidateRegistered(
        updatedCandidate,
        userId
      );
    }

    await CandidateHistoryUtility.createNewCandidateHistory(
      _id,
      userId,
      "update_candidate_campus",
      `Candidate ${updatedCandidate._id} registered`
    );

    if (
      oldCandidate.candidate_admission_status === "report_inscription" &&
      updatedCandidate.candidate_admission_status === "registered"
    ) {
      await CandidateUtility.refundTransanctionHistoryOfCandidate(
        oldCandidate,
        updatedCandidate,
        userId
      );
    }

    //**********Make cvec form_status from closed back to false if status from resigned_after_registered to registered */
    //**********Restore latest cvec form before status closed */
    if (
      oldCandidate.closed_cvec_form_process_id &&
      oldCandidate.candidate_admission_status === "resigned_after_registered"
    ) {
      await FormProcessModel.findByIdAndUpdate(
        oldCandidate.closed_cvec_form_process_id,
        { $set: { is_form_closed: false } }
      );
      await CandidateModel.findByIdAndUpdate(oldCandidate._id, {
        $set: {
          cvec_form_process_id: oldCandidate.closed_cvec_form_process_id,
          closed_cvec_form_process_id: undefined,
        },
      });
    }

    //**********Make admission_document form_status from closed back to false if status from resigned_after_registered to registered */
    //**********Restore latest admission_document form before status closed */
    if (
      oldCandidate.closed_admission_document_process_id &&
      oldCandidate.candidate_admission_status === "resigned_after_registered"
    ) {
      await FormProcessModel.findByIdAndUpdate(
        oldCandidate.closed_admission_document_process_id,
        { $set: { is_form_closed: false } }
      );
      await CandidateModel.findByIdAndUpdate(oldCandidate._id, {
        $set: {
          admission_document_process_id:
            oldCandidate.closed_admission_document_process_id,
          closed_admission_document_process_id: undefined,
        },
      });
    }
  }

  // START REFACTOR UPDATE CANDIDATE STATUS
  await handlerCandidateStatus(
    _id,
    candidate_input,
    updatedCandidate,
    oldCandidate,
    typeOfFormation,
    continuousTypeOfFormation
  );
  // END REFACTOR UPDATE CANDIDATE STATUS

  if (
    oldCandidate.payment === "pending" &&
    !oldCandidate.payment_method &&
    candidate_input.payment_method
  ) {
    await CandidateModel.findByIdAndUpdate(updatedCandidate._id, {
      $set: {
        payment: "pending",
      },
    });
  } else if (
    candidate_input.payment_method &&
    oldCandidate.payment_method !== updatedCandidate.payment_method &&
    updatedCandidate.payment !== "done"
  ) {
    await CandidateModel.findByIdAndUpdate(updatedCandidate._id, {
      $set: {
        payment: "not_done",
      },
    });

    if (
      typeOfFormation &&
      !continuousTypeOfFormation.includes(typeOfFormation.type_of_formation) &&
      oldCandidate.readmission_status !== "readmission_table"
    ) {
      await CandidateUtility.send_FORM_N2(updatedCandidate, lang);
    }
  }
  if (bulkUpdateCandidateQuery.length > 0) {
    await CandidateModel.bulkWrite(bulkUpdateCandidateQuery);
  }

  await StudentAdmissionProcessUtility.updateStudentAdmissionProcessBasedOnStudentData(
    _id
  );
  if (
    candidate_input.payment_method === "cash" &&
    oldCandidate.payment_method !== candidate_input.payment_method
  ) {
    const masterTransaction = await MasterTransactionModel.findOne({
      status: "active",
      candidate_id: updatedCandidate._id,
      intake_channel: updatedCandidate.intake_channel,
      operation_name: { $in: ["payment_of_dp", "down_payment"] },
      status_line_dp_term: "billed",
    })
      .sort({ _id: -1 })
      .lean();
    if (masterTransaction) {
      await MasterTransactionModel.findByIdAndUpdate(masterTransaction._id, {
        $set: {
          nature: "cash",
          method_of_payment: "cash",
          status_line_dp_term: "pending",
        },
      });
      await MasterTransactionUtilities.SaveMasterTransactionHistory(
        masterTransaction, // *************** old master transaction
        "655ed03e608c5a450cea084e", // *************** user 'zetta' id for actor
        "UpdateCandidate", // *************** function name
        "generate_billing_admission" // *************** action
      );
    }
    candidate_input.payment = "pending";
  }

  // Check signature if change to done
  if (
    oldCandidate.signature !== "done" &&
    updatedCandidate.signature === "done"
  ) {
    if (updatedCandidate.billing_id) {
      const billing = await BillingModel.findById(
        updatedCandidate.billing_id
      ).lean();
      if (billing.amount_billed === 0 && billing.deposit_status === "paid") {
        const candidateDataUpdated = await CandidateModel.findByIdAndUpdate(
          updatedCandidate._id,
          { $set: { candidate_admission_status: "registered" } },
          { new: true }
        );

        // *************** Create next candidate for assignment
        //**************** RA_EDH_0188 Keep create readmission assignment student if not exist in assigment table
        const checkResult =
          await CandidateUtility.CheckCandidateExistInReadmission(
            updatedCandidate
          );
        if (!checkResult) {
          const scholarSeason = await ScholarSeasonModel.findById(
            updatedCandidate.scholar_season
          ).lean();
          if (scholarSeason) {
            const startDate = moment(scholarSeason.from.date_utc, "DD/MM/YYYY");
            const finishDate = moment(scholarSeason.to.date_utc, "DD/MM/YYYY");
            const today = moment().utc();

            if (
              today.isSameOrAfter(startDate) &&
              today.isSameOrBefore(finishDate)
            ) {
              await CandidateModel.findByIdAndUpdate(candidateDataUpdated._id, {
                $set: { program_status: "active" },
              });
            }
          }
          await CandidateUtility.createNextCandidateData(candidateDataUpdated);
        }

        await CandidateUtility.addRegisteredCandidateAsStudent({
          candidate: candidateDataUpdated,
          lang,
        });
        await CandidateUtility.send_REGISTRATION_N7(candidateDataUpdated, lang);
      }
    }
  }

  // START REFACTOR GET updatedCandidateNew
  const updatedCandidateNew = await handlerCandidateNew.handleCandidateNew(
    _id,
    candidate_input,
    oldCandidate,
    updatedCandidate,
    is_from_admission_form,
    context,
    userId
  );
  // END REFACTOR GET updatedCandidateNew

  return await CandidateModel.findById(updatedCandidateNew._id);
}
