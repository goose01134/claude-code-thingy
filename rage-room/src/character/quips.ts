import { rng } from '../core/mathx.ts';

/** Things people say at work. */
export type Bark =
  | 'greet'
  | 'idle'
  | 'hurt'
  | 'hurtBad'
  | 'fall'
  | 'wake'
  | 'recovered'
  | 'scared'
  | 'grabbed'
  | 'thrown'
  | 'witness'
  | 'blast'
  | 'reset';

type Lines = Partial<Record<Bark, string[]>>;

const COMMON: Record<Bark, string[]> = {
  greet: ['Oh. Hello.', 'Is this about the email?', 'You booked the full hour?', 'Please read my name tag.'],
  idle: [
    'Is this on the clock?',
    'I was told there would be snacks.',
    'My therapist is going to love this.',
    'Per my last email...',
    'Does this count as cardio?',
    'I signed something. I did not read it.',
  ],
  hurt: [
    'Ow! My good shoulder!',
    'That is going in the report.',
    'Noted!',
    'Rude!',
    'I felt that professionally.',
    'Could we circle back on that?',
    'Constructive criticism, please!',
    'Not the face!',
    'I bruise like a peach!',
  ],
  hurtBad: [
    'I can hear colours!',
    'Tell my inbox I love it!',
    'I see the annual leave!',
    'WORKPLACE INCIDENT!',
    'My spreadsheet flashed before my eyes!',
    'That was my favourite rib!',
  ],
  fall: ['Whoa, whoa, whoa!', 'Not again!', 'Timber!', 'AAAAAH!', 'Gravity! My nemesis!'],
  wake: ['...is it Friday?', 'Did we win?', 'Who turned the floor on?', 'I dreamt I had dental.', 'Mum?'],
  recovered: ['I am fine. Legally, I am fine.', 'Walk it off.', 'Is that all?', 'Still employed!', 'Ten out of ten landing.'],
  scared: [
    'Let us talk about this!',
    'I have a family! Of cats!',
    'Safe word! SAFE WORD!',
    'I am calling HR!',
    'Put that down, please!',
    'Is it too late to unsubscribe?',
  ],
  grabbed: ['Personal space!', 'Unhand me!', 'This is a dry-clean only shirt!', 'We have a policy about this!', 'Put me down gently!'],
  thrown: ['I REGRET NOTHINGGG!', 'I CAN SEE MY DESK FROM HERE!', 'WHEEEE-NO-NO-NO!', 'TELL PAYROLL I TRIED!'],
  witness: ['Better them than me.', 'I saw nothing.', 'Ooh. That will leave a mark.', 'Is that allowed?', 'I am updating my CV.'],
  blast: ['WAS THAT THE TOASTER?!', 'MY EYEBROWS!', 'EVACUATE! EVACUATE!', 'WHO APPROVED EXPLOSIVES?!'],
  reset: ['Good as new. Allegedly.', 'Wait, what day is it?', 'Not this again.', 'I was having a lovely nap.'],
};

const PERSONAL: Record<string, Lines> = {
  gary: {
    greet: ['Hi. Gary, from Accounting.', 'I brought receipts.'],
    idle: ['Eleven years. No sick days.', 'I could be reconciling right now.', 'Pivot tables never hit me.', 'My wife packed soup.'],
    hurt: ['That is not deductible!', 'I will invoice you!', 'Depreciating! I am depreciating!', 'My lumbar!'],
    hurtBad: ['WRITE ME OFF!', 'I AM IN THE RED!'],
    recovered: ['Balance restored.', 'And that is a rounding error.'],
  },
  brenda: {
    greet: ['Have you filled in form 27-B?', 'Hi! This is being documented.'],
    idle: ['There is a workshop about this.', 'I have a form for this.', 'Your tone is noted.', 'Mandatory fun starts at three.'],
    hurt: ['That is a verbal warning!', 'Form 9! FORM 9!', 'Hostile! Work! Environment!', 'Strike one!'],
    hurtBad: ['YOU ARE SO FIRED!', 'THIS IS AN EXIT INTERVIEW!'],
    recovered: ['My office. Five minutes.', 'I have added a note to your file.'],
    witness: ['I will need a witness statement.', 'Technically that is a you problem.'],
  },
  chad: {
    greet: ['Bro. Big fan of the energy.', 'Let us unpack that anger.'],
    idle: ['I do cold plunges.', 'This is just content, bro.', 'Rise. Grind. Repeat.', 'Pain is a growth channel.'],
    hurt: ['Bro!', 'Not the quads!', 'Low-hanging fruit!', 'That is off-brand!', 'My personal brand!'],
    hurtBad: ['LOSING! MOMENTUM!', 'I AM PIVOTING! LITERALLY!'],
    recovered: ['Mindset.', 'I posted through it.', 'Failing forward, baby.'],
    scared: ['Can we take this offline?!', 'I have a podcast!'],
  },
  kyle: {
    greet: ['Hi! First week!', 'Do I get paid for this part?'],
    idle: ['Is this the exposure?', 'They said "other duties".', 'I have a degree in this. Sort of.', 'Do you need a coffee?'],
    hurt: ['Is this onboarding?!', 'Worth it for the experience!', 'I am a volunteer!', 'Ow! Learning opportunity!'],
    hurtBad: ['MUM, I WANT TO COME HOME!', 'CAN I PUT THIS ON MY CV?!'],
    recovered: ['Did I pass?', 'So... full-time offer?'],
  },
  sterling: {
    greet: ['Do you know who I am?', 'Make it quick. Golf at two.'],
    idle: ['We are a family here.', 'Budgets are tight, champ.', 'I remember when desks were oak.', 'Your bonus is under review.'],
    hurt: ['I SIGN YOUR CHEQUES!', 'Insubordination!', 'My good hip!', 'Security!'],
    hurtBad: ['THE SHAREHOLDERS WILL HEAR OF THIS!', 'NOT IN THE GOLF ARM!'],
    recovered: ['You will be hearing from my lawyers.', 'I have survived worse mergers.'],
    scared: ['Name your price!', 'Fine! Pizza party! TWO pizzas!'],
  },
  dolores: {
    greet: ['Wipe your feet.', 'I just mopped that.'],
    idle: ['I just mopped that floor.', 'Thirty years. I have seen worse.', 'Who do you think cleans this up?', 'Union break in ten.'],
    hurt: ['I MOPPED THERE!', 'Hey! Hard hat area!', 'I know where you park!', 'My shift ended at five!'],
    hurtBad: ['THAT IS COMING OUT OF YOUR DEPOSIT!', 'I AM CALLING THE UNION!'],
    recovered: ['Takes more than that, love.', 'You missed a spot.'],
  },
  dummy: {
    greet: ['UNIT 7. READY FOR IMPACT.'],
    idle: ['AWAITING IMPACT.', 'PAIN MODULE NOT INSTALLED.', 'I HAVE SEEN THE WALL. THE WALL SAW ME.'],
    hurt: ['IMPACT RECORDED.', 'DATA. DELICIOUS DATA.', 'ACCEPTABLE.', 'CALIBRATING... OW.'],
    hurtBad: ['WARRANTY VOID.', 'NEW HIGH SCORE.'],
    fall: ['TILT ERROR.', 'HORIZON LOST.'],
    wake: ['REBOOTING. WHY.', 'STILL HERE. UNFORTUNATELY.'],
    recovered: ['AGAIN.', 'STRUCTURAL PRIDE INTACT.'],
    scared: ['FEAR MODULE NOT INSTALLED.'],
    grabbed: ['HANDLE WITH CARE. OR DO NOT.'],
    thrown: ['TRAJECTORY: REGRETTABLE.'],
    witness: ['LOGGING.', 'IMPRESSIVE CRUMPLE ZONE.'],
    blast: ['THERMAL EVENT. LOVELY.'],
    reset: ['FACTORY SETTINGS. BLISS.'],
  },
  // Marcel communicates through the medium of silence.
  marcel: {
    greet: ['. . .'],
    idle: ['(trapped in a box)', '(pulls invisible rope)', '. . .'],
    hurt: ['(silent scream)', '( ! )', '(offended gasp)'],
    hurtBad: ['(very loud silence)', '( !!! )'],
    fall: ['(falls dramatically)'],
    wake: ['(checks that box is still there)'],
    recovered: ['(bows)', '(tips beret)'],
    scared: ['(builds invisible wall)'],
    grabbed: ['(mimes objection)'],
    thrown: ['(flaps arms)'],
    witness: ['(slow clap)'],
    blast: ['(covers ears)'],
    reset: ['(encore)'],
  },
};

const lastLine = new Map<string, string>();

export function quip(id: string, bark: Bark): string {
  const own = PERSONAL[id]?.[bark];
  const pool =
    own && (id === 'marcel' || id === 'dummy') ? own : own && rng.chance(0.62) ? own : COMMON[bark];
  let line = rng.pick(pool);
  if (pool.length > 1) for (let i = 0; i < 4 && line === lastLine.get(id); i++) line = rng.pick(pool);
  lastLine.set(id, line);
  return line;
}
