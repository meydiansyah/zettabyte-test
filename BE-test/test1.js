/**
 * Direction:
 * Return a formatted array of sessions with list of classes & students
 *
 * Expected Result:
 * [
 *  {
 *    session_id: 1,
 *    time: '09:00',
 *    classes: [
 *      {
 *        class_id: 1,
 *        name: 'A',
 *        students: [
 *          { student_id: 1, name: 'Adi' },
 *          { student_id: 1, name: 'Budi' },
 *        ],
 *      },
 *      {
 *        class_id: 2,
 *        name: 'B',
 *        students: [
 *          { student_id: 3, name: 'Bayu' },
 *          { student_id: 4, name: 'Dharma' },
 *        ],
 *      },
 *    ],
 *  },
 *  {
 *    session_id: 2,
 *    time: '10:00',
 *    classes: [
 *      {
 *        class_id: 3,
 *        name: 'C',
 *        students: [
 *          { student_id: 5, name: 'Surya' },
 *          { student_id: 6, name: 'Maha' },
 *        ],
 *      },
 *      {
 *        class_id: 4,
 *        name: 'D',
 *        students: [
 *          { student_id: 7, name: 'Dede' },
 *          { student_id: 8, name: 'Edi' },
 *        ],
 *      },
 *    ],
 *  },
 * ];
 */

const sessions = [
  {
    session_id: 1,
    time: "09:00",
    student: { student_id: 1, name: "Adi" },
    class: { class_id: 1, name: "A" },
  },
  {
    session_id: 2,
    time: "10:00",
    student: { student_id: 5, name: "Surya" },
    class: { class_id: 3, name: "C" },
  },
  {
    session_id: 2,
    time: "10:00",
    student: { student_id: 8, name: "Edi" },
    class: { class_id: 4, name: "D" },
  },
  {
    session_id: 2,
    time: "10:00",
    student: { student_id: 7, name: "Dede" },
    class: { class_id: 4, name: "D" },
  },
  {
    session_id: 1,
    time: "09:00",
    student: { student_id: 3, name: "Bayu" },
    class: { class_id: 2, name: "B" },
  },
  {
    session_id: 1,
    time: "09:00",
    student: { student_id: 2, name: "Budi" },
    class: { class_id: 1, name: "A" },
  },
  {
    session_id: 1,
    time: "09:00",
    student: { student_id: 4, name: "Dharma" },
    class: { class_id: 2, name: "B" },
  },
  {
    session_id: 2,
    time: "10:00",
    student: { student_id: 3, name: "Maha" },
    class: { class_id: 3, name: "C" },
  },
];

function result(sessions) {
  // Your Code Here

  const groupedSession = new Map();

  for (const session of sessions) {
    // Create new grouped session
    if (!groupedSession.has(session.session_id)) {
      groupedSession.set(session.session_id, {
        session_id: session.session_id,
        time: session.time,
        classes: new Map(),
      });
    }

    // Get already the grouped session
    const getSession = groupedSession.get(session.session_id);

    // Create new class if doesnt exists
    if (!getSession.classes.get(session.class.class_id)) {
      getSession.classes.set(session.class.class_id, {
        class_id: session.class.class_id,
        name: session.class.name,
        students: [],
      });
    }

    // Get already classes in session
    const classes = getSession.classes.get(session.class.class_id);

    // Insert the students
    classes.students.push({
      student_id: session.student.student_id,
      name: session.student.name,
    });
  }

  // Return all grouped session

  return Array.from(groupedSession.values()).map((session) => ({
    ...session,
    classes: Array.from(session.classes.values()),
  }));
}

console.log(result(sessions));
