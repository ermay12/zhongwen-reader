import { Story } from "@/types/story";
import cinderella from "./stories/cinderella.json";
import ladyAndTheTramp from "./stories/lady-and-the-tramp.json";
import aladdin from "./stories/aladdin.json";
import mulan from "./stories/mulan.json";
import chickenLittle from "./stories/chicken-little.json";
import goldilocks from "./stories/goldilocks.json";
import hanselAndGretel from "./stories/hansel-and-gretel.json";
import jackAndTheBeanstalk from "./stories/jack-and-the-beanstalk.json";
import littleRedRidingHood from "./stories/little-red-riding-hood.json";
import mrNanguo from "./stories/mr-nanguo.json";
import peterRabbit from "./stories/peter-rabbit.json";
import theGingerbreadMan from "./stories/the-gingerbread-man.json";
import threeLittlePigs from "./stories/three-little-pigs.json";

export const stories: Story[] = [
  threeLittlePigs as Story,
  chickenLittle as Story,
  goldilocks as Story,
  mrNanguo as Story,
  littleRedRidingHood as Story,
  jackAndTheBeanstalk as Story,
  theGingerbreadMan as Story,
  peterRabbit as Story,
  hanselAndGretel as Story,
  cinderella as Story,
  ladyAndTheTramp as Story,
  aladdin as Story,
  mulan as Story,
];

export function getStoryById(id: string): Story | undefined {
  return stories.find((s) => s.id === id);
}
