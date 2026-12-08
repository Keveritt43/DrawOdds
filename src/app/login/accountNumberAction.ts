'use server';

import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {db} from '@/lib/db';
import {newTestAccountSession, sessionCookie, signInDestination, TEST_ACCOUNT_EMAIL, testAccountConfig, validatesAccountNumber} from '@/lib/accountNumberSignIn';

export async function accountNumberSignIn(formData: FormData) {
 const next=signInDestination(formData.get('next'));
 const config=testAccountConfig();
 if (!config || !validatesAccountNumber(formData.get('accountNumber'),config)) {
  redirect('/login?'+new URLSearchParams({error:'account-number',next}));
 }

 const session=newTestAccountSession(config);
 await db.$transaction(async tx=>{
  const user=await tx.user.upsert({
   where:{email:TEST_ACCOUNT_EMAIL}, create:{email:TEST_ACCOUNT_EMAIL,name:'DrawOdds test account'},
   update:{name:'DrawOdds test account'}, select:{id:true},
  });
  await tx.session.create({data:{...session,userId:user.id}});
 });
 const jar=await cookies();
 jar.set(sessionCookie.name,session.sessionToken,{...sessionCookie.options,expires:session.expires});
 redirect(next);
}
