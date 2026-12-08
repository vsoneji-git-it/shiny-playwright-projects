import { test, expect } from '@playwright/test';

test('find highest number in an array', async () => {
  const numbers = [15, 20, 64, 28, 3];
  const highest = Math.max(...numbers);
  expect(highest).toBe(64);
  console.log('The highest number in the array is: ' + highest);
});

test('first print', async () => {
    //let username: string = 'Example User';
    //let points: number = 100;
    //let active: boolean = true;
    //console.log('This is the first print statement' + ' ' + username + ' ' + points + ' ' + active);

    let isActive: boolean = true;
    let hasPermission: boolean = false;

    let decimal: number = 6.5;
    let booleanValue: boolean = true;
    let binary: number = 0x8988;
    let sentence: string = 'My Name is Example User';

    // String
    let greeting: string = "Hello, Typescript";

    //Number
    let userCount: number = 85;

    //Array of numbers
    let scores: number[] = [100,95,98];

    console.log('isActive: ' + isActive);
    console.log('hasPermission: ' + hasPermission);
    console.log('decimal: ' +decimal);
    console.log('binary: ' +binary);
    console.log(`sentence: ${sentence}, decimal: ${decimal}`);

    console.log(scores);
  });

test('Another test', async () => {

const uniqueKey: symbol = Symbol('description');
const obj = {
    [uniqueKey]: 'this is a unique property'
};
console.log(obj[uniqueKey]);
}
);
