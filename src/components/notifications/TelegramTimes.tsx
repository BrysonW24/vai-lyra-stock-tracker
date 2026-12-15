import { ListCard, PlainRow } from '@/components/ScreenKit';

export function TelegramTimes() {
  return (
    <ListCard title="Telegram briefings">
      <p className="px-4 py-2 text-sub text-ink-2">Daily in Sydney time · Individual stock alerts off</p>
      <PlainRow name="Morning news and themes" value="8 am" />
      <PlainRow name="Stocks near recent lows" value="Noon" />
      <PlainRow name="ASX and evening news" value="6 pm" />
    </ListCard>
  );
}
