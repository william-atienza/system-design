// Placeholder for a standard check command that a later task implements.
// It exits 0 so `make verify` and CI can call every command from day one.
const [, , command, task] = process.argv;
console.log(`${command}: not implemented yet; arrives in ${task}.`);
