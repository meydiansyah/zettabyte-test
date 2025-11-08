export async function handlerCvecNumber(_id, candidate_input, oldCandidate) {
  if (candidate_input.cvec_number || candidate_input.ine_number) {
    if (candidate_input.cvec_number) {
      candidate_input.cvec_number = candidate_input.cvec_number.toUpperCase();
    }

    if (candidate_input.ine_number) {
      candidate_input.ine_number = candidate_input.ine_number.toUpperCase();
    }

    if (oldCandidate.cvec_form_process_id) {
      const cvevFormProcess = await FormProcessModel.findById(
        oldCandidate.cvec_form_process_id
      )
        .populate([
          { path: "steps", populate: [{ path: "segments.questions" }] },
        ])
        .lean();
      if (cvevFormProcess) {
        for (const step of cvevFormProcess.steps) {
          if (
            step.step_type === "question_and_field" &&
            step.step_status === "accept"
          ) {
            for (const segment of step.segments) {
              for (const question of segment.questions) {
                if (
                  question.field_type === "cvec_number" &&
                  question.answer.toLowerCase() !==
                    candidate_input.cvec_number.toLowerCase()
                ) {
                  await FormProcessQuestionModel.findByIdAndUpdate(
                    question._id,
                    {
                      $set: {
                        answer: candidate_input.cvec_number,
                      },
                    },
                    {
                      new: true,
                    }
                  );
                } else if (
                  question.field_type === "ine_number" &&
                  question.answer.toLowerCase() !==
                    candidate_input.ine_number.toLowerCase()
                ) {
                  await FormProcessQuestionModel.findByIdAndUpdate(
                    question._id,
                    {
                      $set: {
                        answer: candidate_input.ine_number,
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
        }
      }
    } else {
      const formBuilderIds = await FormBuilderModel.distinct("_id", {
        status: "active",
        template_type: "one_time_form",
      });

      const cvecFormProcesses = await FormProcessModel.find({
        status: "active",
        candidate_id: oldCandidate._id,
        form_builder_id: { $in: formBuilderIds },
      })
        .populate([
          { path: "steps", populate: [{ path: "segments.questions" }] },
        ])
        .lean();

      if (cvecFormProcesses && cvecFormProcesses.length) {
        for (const cvecFormProcess of cvecFormProcesses) {
          for (const step of cvecFormProcess.steps) {
            if (
              step.step_type === "question_and_field" &&
              step.step_status === "accept"
            ) {
              for (const segment of step.segments) {
                for (const question of segment.questions) {
                  if (
                    question.field_type === "cvec_number" &&
                    question.answer.toLowerCase() !==
                      candidate_input.cvec_number.toLowerCase()
                  ) {
                    await FormProcessQuestionModel.findByIdAndUpdate(
                      question._id,
                      {
                        $set: {
                          answer: candidate_input.cvec_number,
                        },
                      },
                      {
                        new: true,
                      }
                    );
                  } else if (
                    question.field_type === "ine_number" &&
                    question.answer.toLowerCase() !==
                      candidate_input.ine_number.toLowerCase()
                  ) {
                    await FormProcessQuestionModel.findByIdAndUpdate(
                      question._id,
                      {
                        $set: {
                          answer: candidate_input.ine_number,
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
          }
        }
      }
    }
  }
}
