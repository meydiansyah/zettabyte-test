/**
 * Direction:
 * Remove duplicated data from array
 *
 * Expected Result:
 * [1, 2, 3, 4, 5]
 */
const data = [1, 4, 2, 3, 5, 3, 2, 4];

function result(data) {
  // Your Code Here

  // OR: You just can use in javascript
  /**
   * return [...new Set(data)];
   */

  const unique = [];

  for (let i = 0; i < data.length; i++) {
    let isDuplicate = false;

    // check for the unique value
    for (let j = 0; j < unique.length; j++) {
      if (data[i] === unique[j]) {
        isDuplicate = true;
        break;
      }
    }

    if (!isDuplicate) {
      unique.push(data[i]);
    }
  }

  return unique;
}

console.log(result(data));
