'use client';

import { useEffect, useState } from 'react';
import { forgetPage, rememberedPage } from './ask-from';
import { cameFrom } from './came-from';
import { ChatWidget } from './ChatWidget';
import { askPageOpen } from './kept-chat';

const stay = () => {};

/** Ask as a page of its own (ask-page-v3.html). The page it was opened from is read from memory, so its address holds no name. */
export function AskPage() {
  const [from, setFrom] = useState(cameFrom);
  // Home is a page to answer about, though the page does not name it. Opened by its address, there is none.
  const [fromHome] = useState(() => rememberedPage()?.path === '/');
  useEffect(askPageOpen, []);
  const onForgetFrom = () => {
    forgetPage();
    setFrom(null);
  };
  return <ChatWidget open onClose={stay} pageFigures={from?.pageFigures} page={{ from, screen: from?.path ?? (fromHome ? '/' : null), onForgetFrom }} />;
}
