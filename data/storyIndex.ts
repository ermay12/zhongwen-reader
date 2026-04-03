import { Story } from '@/types/story';
import threeLittlePigs from './stories/three-little-pigs.json';
import chickenLittle from './stories/chicken-little.json';
import goldilocks from './stories/goldilocks.json';
import mrNanguo from './stories/mr-nanguo.json';
import littleRedRidingHood from './stories/little-red-riding-hood.json';
import jackAndTheBeanstalk from './stories/jack-and-the-beanstalk.json';
import theGingerbreadMan from './stories/the-gingerbread-man.json';
import peterRabbit from './stories/peter-rabbit.json';

export const stories: Story[] = [
  threeLittlePigs as Story,
  chickenLittle as Story,
  goldilocks as Story,
  mrNanguo as Story,
  littleRedRidingHood as Story,
  jackAndTheBeanstalk as Story,
  theGingerbreadMan as Story,
  peterRabbit as Story,
];

export function getStoryById(id: string): Story | undefined {
  return stories.find(s => s.id === id);
}
