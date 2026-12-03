export const db = { path: '' };
export const orgId = 'inter-limeira';
export const useEmulators = false;
export const auth = { currentUser: null };
const respondent = { currentUser: null, async authStateReady() {} };
export const respondentFirebase = () => ({ auth: respondent, db });
