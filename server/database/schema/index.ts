// Every table, once. The parts are in schema/. Change one there, then run `npm run db:generate`: that writes the migration into server/migrations, and Dresser runs it at the next start.
// One database for everybody. Whatever belongs to a person has their user id in its key, and core/user.ts says who that is.
// The columns of a thing have the names of its fields in shared/types.ts; what is itself a list or an object is kept as JSON.

export * from './people.ts';
export * from './pictures.ts';
export * from './shopping.ts';
export * from './system.ts';
export * from './tables.ts';
export * from './users.ts';
export * from './wardrobe.ts';
