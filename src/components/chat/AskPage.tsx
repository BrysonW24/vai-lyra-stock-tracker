'use client';

import { useEffect, useState } from 'react';
import { cameFrom } from './came-from';
import { ChatWidget } from './ChatWidget';
import { askPageOpen } from './kept-chat';

const stay = () => {};

/** Ask as a page of its own (ask-page-v3.html). The page it was opened from is read from memory, so its address holds no name. */
export function AskPage() {
  const [from, setFrom] = useState(cameFrom);
  useEffect(askPageOpen, []);
  return <ChatWidget open onClose={stay} pageFigures={from?.pageFigures} page={{ from, onForgetFrom: () => setFrom(null) }} />;
}
