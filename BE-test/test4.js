/**
 * Direction:
 * Find missing number from the list
 *
 * Expected Result:
 * 8
 */
const numbers = [9, 6, 4, 2, 3, 5, 7, 0, 1];

function result(numbers) {
  // Your Code Here

  const length = numbers.length;
  const expected = (length * (length + 1)) / 2;
  const actual = numbers.reduce((a, b) => a + b, 0);
  return expected - actual;
}

console.log(result(numbers));
