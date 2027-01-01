import { Podium } from '@/components/Podium';
import { FrontPages } from '@/components/FrontPages';
import { TopicGrid } from '@/components/TopicGrid';
import { SameQuestion } from '@/components/SameQuestion';
import { SureField } from '@/components/SureField';
import { BoldMap } from '@/components/BoldMap';
import { DueNext } from '@/components/DueNext';

export default function Home() {
  return (
    <>
      <Podium />
      <FrontPages />
      <TopicGrid />
      <SameQuestion />
      <SureField />
      <BoldMap />
      <DueNext />
    </>
  );
}
