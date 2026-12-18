import {test,expect}  from '@playwright/test';

test('reverseString function reverses a string correctly', async () => {
    function reverseString(str: string): string {
        return str.split('').reverse().join('');
    }
          expect(reverseString("hello")).toBe("olleh");
});