/**
 * Direction:
 * Remove key that have null or undefined value
 *
 * Expected Result:
 * [
 *   { session_name: 'first test', classes: [{ students: [{ student_name: 'budi' }] }] },
 *   { classes: [{ class_name: 'second class', students: [{ student_name: 'adi' }] }] },
 * ]
 */
const data = [
  {
    session_name: "first test",
    classes: [{ class_name: undefined, students: [{ student_name: "budi" }] }],
  },
  {
    session_name: null,
    classes: [
      { class_name: "second class", students: [{ student_name: "adi" }] },
    ],
  },
];

function result(data) {
  const filteredData = [];

  for (const session of data) {
    const _data = {};

    // Only include session_name if it’s not null or undefined
    if (session.session_name != null) {
      _data.session_name = session.session_name;
    }

    if (session.classes) {
      const classList = [];

      for (const _class of session.classes) {
        const cls = {};

        if (_class.class_name != null) {
          cls.class_name = _class.class_name;
        }

        if (_class.students) {
          const studentList = _class.students
            .filter((s) => s.student_name != null)
            .map((s) => ({ student_name: s.student_name }));

          if (studentList.length > 0) {
            cls.students = studentList;
          }
        }

        if (Object.keys(cls).length > 0) {
          classList.push(cls);
        }
      }

      if (classList.length > 0) {
        _data.classes = classList;
      }
    }

    if (Object.keys(_data).length > 0) {
      filteredData.push(_data);
    }
  }

  return filteredData;
}

console.log(result(data));
