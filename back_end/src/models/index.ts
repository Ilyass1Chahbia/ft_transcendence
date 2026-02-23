import { createUserTable } from "./user";


export async function initDB() {
   /// create the user table
  await createUserTable();
}