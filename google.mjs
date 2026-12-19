import {OAuth2Client} from 'google-auth-library';
const client=new OAuth2Client();
export async function verify(credential){
 try{
  const audience=process.env.GOOGLE_CLIENT_ID;
  if(!audience||typeof credential!=='string')throw Error();
  const ticket=await client.verifyIdToken({idToken:credential,audience});
  return ticket.getPayload().sub;
 }catch{
  throw Error('Google sign-in failed. Please sign in again.');
 }
}
