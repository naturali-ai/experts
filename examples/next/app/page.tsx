'use client';

import { useState } from 'react';
import { Chat, SignIn } from '@naturali/experts-ui/components';

const Page = () => {
  const [signIns, setSignIns] = useState(0);
  const reload = () => setSignIns((count) => count + 1);
  return (
    <main>
      <SignIn onSignedIn={reload} onSignedOut={reload} />
      <Chat key={signIns} />
    </main>
  );
};

export default Page;
