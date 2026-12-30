// The six-question generator.
//
// Six answers in, a program out. This file is only the rules: it takes the answers and the lift
// library and returns the same shape program.js edits, so everything it proposes can be changed
// afterwards and nothing here is special-cased downstream.
//
// It is a separate file, and a pure function, so it can be run outside the browser and checked
// against the real library - every combination of answers, every slot, every lift name.
//
// The rules, as decided:
//
//   Days a week pick the split by name: 1 full body, 2 full body twice, 3 full body three times,
//   4 upper / lower twice, 5 push / pull / legs plus an upper and an arms-and-shoulders day,
//   6 push / pull / legs twice.
//   One template per training day, so the rotation on the Plans card has exactly as many rungs
//   as days you said you had. Where a split repeats a session - full body twice, upper twice -
//   the second one takes the next lift for each slot, so A and B are not the same workout.
//
//   Each template is an ordered list of movement slots. Your kit picks the lift for each slot,
//   in the order written here: nothing is inferred from muscle names, because the difference
//   between a good default and a bad one is not something a muscle tag knows.
//
//   Four slot classes carry the prescription: P 4 x 5-8, S 3 x 8-10, I 3 x 10-15, and H 4 x 10-15
//   for a muscle no compound in the week pays - side delts, rear delts, calves. Experience moves
//   both the set count and the target reserve - first year one fewer set at RIR 3, a few years as
//   written at RIR 2, experienced one more set at RIR 1.
//
//   Session length fills slots until the app's own arithmetic - 3.4 minutes a working set,
//   rest included - reaches the time you have. Three slots is the floor whatever you answer,
//   because two is not a session.
//
//   Each muscle group can be asked for more, for less, or for nothing. Focus adds one more slot
//   for that area to every session that trains it, placed beside the slot it doubles, and the
//   time cap then displaces the lowest-priority slot rather than making the session longer. Less
//   focus takes a set off each of that area's slots instead of removing anything, because an area
//   you want less of is not an area you want gone. Don't train takes the slots out before the
//   clock is counted, so the time goes to what is left rather than to a gap.
//
//   A session left with fewer than three lifts is not a session, so that day goes to the workouts
//   that do still have lifts - four days and no legs is four upper-body days, not two days and
//   two empty rungs. Both answers are kept. Only when nothing in the split survives is the week
//   left short.
//
//   A block is optional and carries only its length: the app's own defaults do the rest - a
//   deload week at the end, reserve ramping from the target down to two harder.
(function (root) {
  'use strict';

  /* ---------- the slot table ---------- */

  // Each slot is an ordered list of [name, equipment] from the library. The first one your kit
  // allows is what you get; a session never takes the same lift twice, so a slot that repeats
  // moves down the list. A slot with nothing your kit can do is left out - bodyweight alone has
  // no overhead press worth prescribing, and inventing one would be worse than saying nothing.
  var SLOTS = {
    squat: { area: 'legs', label: 'Squat', picks: [
      ['Barbell Squat', 'Barbell'],
      ['Hack Squat', 'Machine'],
      ['Dumbbell Goblet Squat', 'Dumbbell'],
      ['Barbell Front Squat', 'Barbell'],
      ['Leg Press', 'Machine'],
      ['Dumbbell Squat', 'Dumbbell'],
      ['Bodyweight Squat', 'Bodyweight'],
    ] },
    hpress: { area: 'chest', label: 'Horizontal press', picks: [
      ['Barbell Bench Press', 'Barbell'],
      ['Dumbbell Bench Press', 'Dumbbell'],
      ['Machine Bench Press', 'Machine'],
      ['Cable Bench Press', 'Cable'],
      ['Push-up', 'Bodyweight'],
      ['Push-Up Wide', 'Bodyweight'],
    ] },
    incline: { area: 'chest', label: 'Incline press', picks: [
      ['Barbell Incline Bench Press', 'Barbell'],
      ['Dumbbell Incline Bench Press', 'Dumbbell'],
      ['Cable Incline Bench Press', 'Cable'],
      ['Decline Push-up', 'Bodyweight'],
      ['Push-Ups With Feet Elevated', 'Bodyweight'],
    ] },
    vpress: { area: 'shoulders', label: 'Overhead press', picks: [
      ['Barbell Seated Overhead Press', 'Barbell'],
      ['Dumbbell Seated Shoulder Press', 'Dumbbell'],
      ['Lever Military Press', 'Machine'],
      ['Cable Shoulder Press', 'Cable'],
      ['Dumbbell Standing Overhead Press', 'Dumbbell'],
      ['Barbell Shoulder Press', 'Barbell'],
    ] },
    row: { area: 'back', label: 'Row', picks: [
      ['Barbell Bent Over Row', 'Barbell'],
      ['Bent Over Two-Dumbbell Row', 'Dumbbell'],
      ['Cable Seated Row', 'Cable'],
      ['Lever Seated Row', 'Machine'],
      ['Inverted Row', 'Bodyweight'],
      ['Barbell Pendlay Row', 'Barbell'],
    ] },
    vpull: { area: 'back', label: 'Vertical pull', picks: [
      ['Pullups', 'Bodyweight'],
      ['Cable Pulldown', 'Cable'],
      ['Assisted Pull-up', 'Machine'],
      ['Chin-Up', 'Bodyweight'],
      ['Cable Lateral Pulldown With V-bar', 'Cable'],
    ] },
    hinge: { area: 'legs', label: 'Hinge', picks: [
      ['Barbell Romanian Deadlift', 'Barbell'],
      ['Dumbbell Romanian Deadlift', 'Dumbbell'],
      ['Cable Pull Through (with Rope)', 'Cable'],
      ['Lever Back Extension', 'Machine'],
      // With only bodyweight the hinge was a glute-ham raise, which asks for a bench built for
      // it or somebody to hold your ankles. A bridge on the floor asks for the floor. 30 Dec 2026.
      ['Low Glute Bridge On Floor', 'Bodyweight'],
      ['Glute-ham Raise', 'Bodyweight'],
      ['Barbell Deadlift', 'Barbell'],
    ] },
    legpress: { area: 'legs', label: 'Leg press or split squat', picks: [
      ['Leg Press', 'Machine'],
      ['Dumbbell Single Leg Split Squat', 'Dumbbell'],
      ['Barbell Single Leg Split Squat', 'Barbell'],
      ['Split Squats', 'Bodyweight'],
      ['Narrow Stance Leg Press', 'Machine'],
    ] },
    splitsquat: { area: 'legs', label: 'Split squat', picks: [
      ['Dumbbell Single Leg Split Squat', 'Dumbbell'],
      ['Barbell Single Leg Split Squat', 'Barbell'],
      ['Leg Press', 'Machine'],
      ['Split Squats', 'Bodyweight'],
      ['Barbell Walking Lunge', 'Barbell'],
    ] },
    chestiso: { area: 'chest', label: 'Chest isolation', picks: [
      ['Butterfly', 'Machine'],
      ['Cable Middle Fly', 'Cable'],
      ['Dumbbell Flyes', 'Dumbbell'],
      ['Cable Low Fly', 'Cable'],
      ['Push-Up Wide', 'Bodyweight'],
    ] },
    sidedelt: { area: 'shoulders', label: 'Side delt', picks: [
      ['Dumbbell Lateral Raise', 'Dumbbell'],
      ['Cable Lateral Raise', 'Cable'],
      ['Lever Lateral Raise', 'Machine'],
      ['Barbell Upright Row', 'Barbell'],
      ['Dumbbell Seated Lateral Raise', 'Dumbbell'],
    ] },
    reardelt: { area: 'shoulders', label: 'Rear delt', picks: [
      ['Dumbbell Rear Delt Raise', 'Dumbbell'],
      ['Cable Rear Delt Fly', 'Cable'],
      ['Lever Seated Reverse Fly', 'Machine'],
      ['Barbell Rear Delt Raise', 'Barbell'],
    ] },
    biceps: { area: 'arms', label: 'Biceps', picks: [
      ['Barbell Curl', 'Barbell'],
      ['Dumbbell Bicep Curl', 'Dumbbell'],
      ['Cable Curl', 'Cable'],
      ['Lever Preacher Curl', 'Machine'],
      ['Dumbbell Hammer Curl', 'Dumbbell'],
      ['Biceps Pull-up', 'Bodyweight'],
    ] },
    triceps: { area: 'arms', label: 'Triceps', picks: [
      ['Cable Pushdown (with Rope Attachment)', 'Cable'],
      ['Barbell Lying Triceps Extension', 'Barbell'],
      ['Dumbbell Lying Triceps Extension', 'Dumbbell'],
      ['Dip Machine', 'Machine'],
      ['Bench Dips', 'Bodyweight'],
      ['Dumbbell One-Arm Triceps Extension', 'Dumbbell'],
    ] },
    // A curl and a triceps lift in turn, for every kind of equipment, so that the three
    // full-body workouts do not all take a curl. They did until 30 December 2026: a full-body
    // week had fifteen sets for the biceps and no lift for the triceps at all.
    arms: { area: 'arms', label: 'Arms', picks: [
      ['Barbell Curl', 'Barbell'],
      ['Cable Pushdown (with Rope Attachment)', 'Cable'],
      ['Dumbbell Bicep Curl', 'Dumbbell'],
      ['Barbell Lying Triceps Extension', 'Barbell'],
      ['Cable Curl', 'Cable'],
      ['Dumbbell Lying Triceps Extension', 'Dumbbell'],
      ['Lever Preacher Curl', 'Machine'],
      ['Dip Machine', 'Machine'],
      ['Bench Dips', 'Bodyweight'],
      ['Biceps Pull-up', 'Bodyweight'],
    ] },
    shrug: { area: 'back', label: 'Shrug', picks: [
      ['Barbell Shrug', 'Barbell'],
      ['Dumbbell Shrug', 'Dumbbell'],
      ['Lever Shrug', 'Machine'],
      ['Cable Shrugs', 'Cable'],
    ] },
    hamcurl: { area: 'legs', label: 'Hamstring curl', picks: [
      ['Lever Lying Leg Curl', 'Machine'],
      ['Seated Leg Curl', 'Machine'],
      ['Cable Assisted Inverse Leg Curl', 'Cable'],
      ['Glute-ham Raise', 'Bodyweight'],
      ['Inverse Leg Curl (bench Support)', 'Bodyweight'],
    ] },
    quadext: { area: 'legs', label: 'Quad extension', picks: [
      ['Lever Leg Extension', 'Machine'],
      ['Leg Extensions', 'Machine'],
      ['Walking Lunge', 'Bodyweight'],              // before the sissy squat, for the same reason
      ['Sissy Squat', 'Bodyweight'],
      ['Single-Leg Leg Extension', 'Machine'],
    ] },
    calves: { area: 'legs', label: 'Calves', picks: [
      ['Standing Calf Raises', 'Machine'],
      ['Barbell Standing Calf Raise', 'Barbell'],
      ['Dumbbell Seated Calf Raise', 'Dumbbell'],
      ['Cable Standing Calf Raise', 'Cable'],
      ['Bodyweight Standing Calf Raise', 'Bodyweight'],
    ] },
    core: { area: 'core', label: 'Core', picks: [
      ['Cable Crunch', 'Cable'],
      ['Ab Crunch Machine', 'Machine'],
      ['Hanging Leg Raise', 'Bodyweight'],
      ['Decline Crunch', 'Bodyweight'],
      ['Dumbbell Side Bend', 'Dumbbell'],
    ] },
  };

  /**
   * Each template, in the order its lifts are trained: [slot, class, sets, most sets].
   *
   * BUILT THE WAY THE WELL-KNOWN ROUTINES ARE, since 30 December 2026. Until then a full-body
   * week was one row of eight movements trained three times, two sets a lift, with the calves on
   * every day at the same four sets the bench press started from; Filip made weeks with it and
   * said what was wrong - too few sets for the big muscles, too many lifts, the same exercise
   * coming back, too much for the calves, nothing for the back of the legs. Seven published
   * routines were read that day (`voorstel-schemas-zoals-de-bekende-routines-2026-12-30`: the
   * r/Fitness beginner routine, GZCLP, 5/3/1 for Beginners, StrengthLog's full body, Lyle
   * McDonald's upper / lower, PHUL, the Reddit push / pull / legs), and what they share is what
   * these rows are: five to seven lifts at about three sets, days that differ from one another,
   * the hamstrings with a lift of their own, the calves once a week in full body, and the main
   * lift changing between the two days of one kind.
   *
   * The SETS are the slot's own and no longer the class's. A class says how a lift is done -
   * reps and rest - and a slot says how much of the session it is worth: the bench press opens
   * Upper on four sets and is one of three presses on Push B on three.
   *
   * WHAT COMES LAST GOES FIRST. A session that does not fit its minutes loses its last lift, not
   * a set off each of them, so the first lifts keep three sets; and time left over goes to the
   * lifts already there, first lift first, before [extra] adds another. See buildOne.
   */
  function T(title, areas, slots, extra) { return { title: title, areas: areas, slots: slots, extra: extra || [] }; }
  var FULL = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];
  /** A session that stays the lifts its template names: a first year's, which come back to be learnt. */
  function same(t) { t.same = true; return t; }
  var TEMPLATES = {
    // One day a week: the six compounds and nothing else.
    one: T('Full body', FULL,
      [['squat', 'P', 3, 4], ['hpress', 'P', 3, 4], ['row', 'S', 3, 4], ['hinge', 'S', 3, 4], ['vpress', 'S', 3, 4], ['vpull', 'S', 2, 4]],
      [['core', 'I', 2, 3], ['arms', 'I', 2, 3]]),
    // Two days: between them every big muscle has a lift of its own.
    twoA: T('Full body', FULL,
      [['squat', 'P', 3, 4], ['hpress', 'P', 3, 4], ['row', 'S', 3, 4], ['hamcurl', 'I', 3, 3], ['triceps', 'I', 3, 3], ['core', 'I', 2, 3]],
      [['sidedelt', 'I', 2, 3]]),
    twoB: T('Full body', FULL,
      [['hinge', 'P', 3, 4], ['vpress', 'S', 3, 4], ['vpull', 'S', 3, 4], ['legpress', 'S', 3, 4], ['biceps', 'I', 3, 3], ['calves', 'I', 2, 3]],
      [['core', 'I', 2, 3]]),
    // Three days: three different sessions. A chest lift on each, a row or a pull on each, the
    // quads on A and C, the hamstrings on A and B, the calves once.
    fullA: T('Full body', FULL,
      [['squat', 'P', 3, 4], ['hpress', 'P', 3, 4], ['row', 'S', 3, 4], ['hamcurl', 'I', 3, 3], ['sidedelt', 'I', 3, 3], ['core', 'I', 2, 3]],
      [['triceps', 'I', 2, 3]]),
    fullB: T('Full body', FULL,
      [['hinge', 'P', 3, 4], ['vpress', 'S', 3, 4], ['vpull', 'S', 3, 4], ['chestiso', 'I', 3, 3], ['triceps', 'I', 3, 3], ['core', 'I', 2, 3]],
      [['biceps', 'I', 2, 3]]),
    fullC: T('Full body', FULL,
      [['legpress', 'S', 3, 4], ['incline', 'S', 3, 4], ['row', 'S', 3, 4], ['reardelt', 'I', 3, 3], ['biceps', 'I', 3, 3], ['calves', 'I', 2, 3]],
      [['hamcurl', 'I', 2, 3]]),
    // A first year: two sessions of five lifts, taken in turn, so the same few lifts come back
    // often enough to be learned. Every beginner routine read is built so.
    begA: same(T('Full body', FULL,
      [['squat', 'N', 3, 4], ['hpress', 'N', 3, 4], ['row', 'N', 3, 4], ['hamcurl', 'I', 2, 3], ['core', 'I', 2, 3]],
      [['triceps', 'I', 2, 3]])),

    begB: same(T('Full body', FULL,
      [['hinge', 'N', 3, 4], ['vpress', 'N', 3, 4], ['vpull', 'N', 3, 4], ['legpress', 'N', 2, 3], ['biceps', 'I', 2, 3]],
      [['core', 'I', 2, 3]])),

    upper: T('Upper', ['chest', 'back', 'shoulders', 'arms'],
      [['hpress', 'P', 4, 4], ['row', 'S', 3, 4], ['vpress', 'S', 3, 4], ['vpull', 'S', 3, 4], ['triceps', 'I', 2, 3], ['biceps', 'I', 2, 3]],
      [['sidedelt', 'I', 3, 3], ['reardelt', 'I', 3, 3]]),
    // The leg days: a hinge and a leg curl for the back of the legs, as the well-known routines
    // have it. The curl was moved out for a few hours on 30 December 2026 because the card read
    // the hamstrings high - which was the library paying them half a set for every squat, not the
    // week training them. Read right, a leg day without the curl leaves them at 6 a week.
    // The calf raise is three sets and may take a fourth when the week has time over and the
    // calves stand under their range: two leg days of three are 6 a week against 8 to 16
    // (Filip, 31 December 2026). At an hour the rows fill the session and nothing changes.
    lower: T('Lower', ['legs', 'core'],
      [['squat', 'P', 4, 4], ['hinge', 'S', 3, 4], ['splitsquat', 'S', 3, 4], ['hamcurl', 'I', 2, 3], ['calves', 'I', 3, 4], ['core', 'I', 2, 3]],
      [['quadext', 'I', 2, 3]]),
    // The main lift changes between the two days of a kind: the bench opens Push A and the
    // overhead press Push B; a row opens Pull A and a pull-up or pulldown Pull B.
    // One lift for the triceps on Push and one for the biceps on Pull, at two sets: three presses
    // have already paid the triceps five sets by then and three pulls the biceps as many, and a
    // second arm lift put both over their range on six days (19.5 and 18 against 8 to 16).
    pushA: T('Push', ['chest', 'shoulders', 'arms'],
      [['hpress', 'P', 4, 4], ['vpress', 'S', 3, 4], ['incline', 'S', 3, 4], ['sidedelt', 'I', 3, 4], ['chestiso', 'I', 2, 3], ['triceps', 'I', 2, 3]],
      [['triceps', 'I', 2, 3]]),
    pushB: T('Push', ['chest', 'shoulders', 'arms'],
      [['vpress', 'P', 4, 4], ['hpress', 'S', 3, 4], ['incline', 'S', 3, 4], ['sidedelt', 'I', 3, 4], ['chestiso', 'I', 2, 3], ['triceps', 'I', 2, 3]],
      [['triceps', 'I', 2, 3]]),
    pullA: T('Pull', ['back', 'arms'],
      [['row', 'P', 4, 4], ['vpull', 'S', 3, 4], ['row', 'S', 3, 4], ['reardelt', 'I', 3, 4], ['shrug', 'I', 2, 3], ['biceps', 'I', 2, 3]],
      [['biceps', 'I', 2, 3]]),
    pullB: T('Pull', ['back', 'arms'],
      [['vpull', 'S', 4, 4], ['row', 'S', 3, 4], ['vpull', 'S', 3, 4], ['reardelt', 'I', 3, 4], ['shrug', 'I', 2, 3], ['biceps', 'I', 2, 3]],
      [['biceps', 'I', 2, 3]]),
    legs: T('Legs', ['legs', 'core'],
      [['squat', 'P', 4, 4], ['hinge', 'S', 3, 4], ['legpress', 'S', 3, 4], ['hamcurl', 'I', 2, 3], ['calves', 'I', 3, 4], ['core', 'I', 2, 3]],
      [['quadext', 'I', 2, 3]]),
  };

  var TITLE = {};
  Object.keys(TEMPLATES).forEach(function (k) { TITLE[k] = TEMPLATES[k].title; });

  // One template per training day, as [template, variant]. The variant is which lift each slot
  // takes, so the second Upper of the week is not the first one again. Names are not written
  // here: a day is called Push when it is the only one of its name and Push A when it is not.
  var SPLITS = {
    1: [['one', 0]],
    2: [['twoA', 0], ['twoB', 0]],
    // Full body three times, not push / pull / legs: on three days a three-way split trains each
    // muscle once a week (Filip's call, 21 December 2026). Three different sessions since the 30th.
    3: [['fullA', 0], ['fullB', 0], ['fullC', 1]],
    4: [['upper', 0], ['lower', 0], ['upper', 1], ['lower', 1]],
    // Push, pull, legs, then upper and lower: every muscle twice a week. The fifth day was Arms
    // & Shoulders from 21 to 30 December, which left the legs with one session; Filip's call.
    5: [['pushA', 0], ['pullA', 0], ['legs', 0], ['upper', 1], ['lower', 1]],
    6: [['pushA', 0], ['pullA', 0], ['legs', 0], ['pushB', 1], ['pullB', 1], ['legs', 1]],
  };
  // A first year on one to three days: the two beginner sessions, in turn.
  var FIRST_YEAR = { 1: [['begA', 0]], 2: [['begA', 0], ['begB', 0]], 3: [['begA', 0], ['begB', 0]] };

  var SPLIT_NAME = {
    1: 'Full body', 2: 'Full body', 3: 'Full body', 4: 'Upper / Lower',
    5: 'Push / Pull / Legs + Upper / Lower', 6: 'Push / Pull / Legs',
  };

  // What a focus doubles, in order of what it would rather add. The first slot the template
  // already has is the one that gets a second entry; a template that trains none of them - legs
  // on a Push day - is left alone.
  var EMPHASIS = {
    chest: ['chestiso', 'incline', 'hpress'],
    back: ['row', 'vpull', 'shrug'],
    shoulders: ['sidedelt', 'vpress', 'reardelt'],
    arms: ['biceps', 'triceps', 'arms'],
    legs: ['quadext', 'legpress', 'splitsquat', 'hinge', 'squat'],
  };

  /**
   * What each slot class asks for.
   *
   * [rest] is seconds, and null means the lifter's own default - which is the right answer for
   * the middle of a session. A main compound wants longer than a default and an isolation lift
   * wants less, and saying so is most of the difference between a program that reads as designed
   * and one that reads as generated.
   *
   * [bw] is the same slot when the lift turns out to be bodyweight. A push-up prescribed 4 x 5-8
   * is a prescription almost nobody can make hard, and a pull-up at 10-15 is one almost nobody
   * can start. The ranges are wider than the loaded ones on purpose: with no weight to add, reps
   * are the only thing that can move, and a bodyweight lift that takes added load can grow out of
   * the range from the top.
   */
  var CLASS = {
    P: { lo: 5, hi: 8, rest: 180, bw: { lo: 6, hi: 12 } },
    S: { lo: 8, hi: 10, rest: null, bw: { lo: 8, hi: 15 } },
    I: { lo: 10, hi: 15, rest: 90, bw: { lo: 12, hi: 20 } },
    // The main lifts of a first year: 8 to 12, where a beginner learns the lift on a weight they
    // can move well. It is what every P becomes when the answer is "first year".
    N: { lo: 8, hi: 12, rest: 150, bw: { lo: 8, hi: 15 } },
  };

  // First year, a few years, experienced: how close to failure. How many sets is the clock's to
  // say - it was "one set fewer" and "one set more" until 30 December 2026, which the clock then
  // took back at sixty minutes, so a first year was handed the same week as a few years.
  var LEVEL = {
    'new': { rir: 3 },
    some: { rir: 2 },
    'long': { rir: 1 },
  };

  /**
   * Hard sets per muscle a week, as the app's own Stats.DEFAULT_TARGETS has them.
   *
   * Pinned on the Kotlin side by ProTest: the builder and the Stats tab have to agree about what
   * a week should hold, or the page tells somebody their plan is light about a number the app
   * will later call fine.
   */
  var TARGETS = {
    Chest: [10, 20], 'Upper chest': [6, 12],
    Back: [10, 20], Lats: [10, 20], Traps: [6, 14], 'Lower back': [4, 10],
    Shoulders: [8, 18], 'Front delts': [6, 12], 'Side delts': [8, 18], 'Rear delts': [8, 16],
    Arms: [8, 16], Biceps: [8, 16], Triceps: [8, 16], Forearms: [4, 10],
    Legs: [10, 20], Quads: [10, 20], Hamstrings: [8, 16], Glutes: [8, 16],
    Calves: [8, 16], Adductors: [4, 10],
    Core: [6, 14], Abs: [6, 14], Obliques: [4, 10], Neck: [4, 8],
  };

  /**
   * What a week of this plan asks of each muscle, counted the way the app counts it: a working
   * set is one for the lift's main muscle and a half for each of the others it names.
   *
   * Only the muscles a plan actually trains are returned, each with how it sits against the
   * target - under, in, or over - so a reader can see where a week is thin before they send it.
   */
  /**
   * The week as it is trained: the workouts taken in turn and round again, for as many sessions
   * as the days answered. A plan can hold fewer workouts than days since 30 December 2026, when
   * two that came out the same became one, and three sessions of two workouts are still three
   * sessions' worth of sets - so every "a week" count is taken over this and not over the
   * workouts. A plan without `sessions` (one started from scratch) is one session a workout.
   */
  function week(plan) {
    var n = Math.max(plan.sessions || 0, plan.templates.length);
    var out = [];
    for (var w = 0; w < n && plan.templates.length; w++) out.push(plan.templates[w % plan.templates.length]);
    return out;
  }

  function volume(plan) {
    var by = {}, aimed = {};
    week(plan).forEach(function (t) {
      t.items.forEach(function (i) {
        var e = plan.lifts[i.exId];
        // A full set for the muscle it is filed under and for every other main muscle the
        // library names (`ms`), as the app counts a week.
        [e.g].concat(e.ms || []).forEach(function (g) {
          by[g] = (by[g] || 0) + i.sets;
          aimed[g] = true;                       // something in the plan is for this muscle
        });
        (e.s || []).forEach(function (g) { by[g] = (by[g] || 0) + i.sets * 0.5; });
      });
    });
    return Object.keys(by).map(function (g) {
      var t = TARGETS[g];
      var sets = Math.round(by[g] * 10) / 10;
      // A muscle no lift is aimed at is not judged. Every row pays the forearms and every squat
      // pays the lower back, and calling a plan short of forearms because nothing is aimed at
      // them would be noise dressed as advice.
      return {
        group: g, sets: sets, lo: t && t[0], hi: t && t[1], aimed: !!aimed[g],
        // A verdict only on the muscles the app's own card judges a week on: the front delts are
        // named by every press and have a range, and no card calls a week heavy on them.
        state: !t || !aimed[g] || !JUDGED[g] ? 'none' : sets < t[0] ? 'light' : sets > t[1] ? 'heavy' : 'on',
      };
    }).sort(function (a, b) { return b.sets - a.sets; });
  }

  // The muscles a week is judged on: the app's `Planner.judged`.
  var JUDGED = {};
  ['Chest', 'Back', 'Lats', 'Shoulders', 'Side delts', 'Rear delts', 'Biceps', 'Triceps', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs']
    .forEach(function (g) { JUDGED[g] = true; });

  // The movements that are a lift of several joints: brought in as an extra, they come at three
  // sets and can grow to four; everything else at two and three.
  var COMPOUND = {};
  ['squat', 'hpress', 'incline', 'vpress', 'row', 'vpull', 'hinge', 'legpress', 'splitsquat']
    .forEach(function (k) { COMPOUND[k] = true; });
  var EXTRA_LIFTS = 2;      // lifts a session may take beyond its template's rows

  var MIN_SLOTS = 3;        // two lifts is not a session, whatever the clock says
  var MIN_SETS = 2;
  // The app's own arithmetic for the time a working set takes, rest included:
  // Engine.MINUTES_PER_WORKING_SET. It was 3 here until 21 December 2026, which is what the app
  // used before it measured a real log and moved to 3.4 - so an hour asked for came out as
  // twenty sets that the app itself then called 68 minutes. Filip's call that day: fill at the
  // figure the app estimates with, here and in the app together.
  var MIN_PER_SET = 3.4;

  /* ---------- the plan ---------- */

  function todayDay() {
    var d = new Date();
    // LocalDate.toEpochDay on the other side: the calendar day where the lifter is, not UTC.
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  }

  /** The slot list a template trains, with a second slot added for each area asked for. */
  function slotsFor(tpl, focus) {
    var slots = tpl.slots.map(function (s) { return s.slice(); });
    (focus || []).forEach(function (area) {
      if (tpl.areas.indexOf(area) < 0) return;
      var pref = EMPHASIS[area] || [];
      for (var p = 0; p < pref.length; p++) {
        var at = -1;
        for (var i = 0; i < slots.length; i++) if (slots[i][0] === pref[p]) at = i;
        // The added lift is a second one beside the first, not the session's main lift again:
        // three sets, and a heavy opener's twin is done at the supporting range.
        if (at >= 0) { slots.splice(at + 1, 0, [slots[at][0], slots[at][1] === 'P' ? 'S' : slots[at][1], 3, 3]); return; }
      }
    });
    return slots;
  }

  /**
   * One session, as a list of library keys. No ids are handed out here, because a session may
   * be built and thrown away: whether a template is worth a day in the week is only knowable
   * by building it.
   *
   * THE CLOCK, in three steps (30 December 2026):
   *  1. the template's lifts in order, each on its own sets, for as long as a whole one fits.
   *     The first three are always there, on two sets if that is all the time allows;
   *  2. time left over goes to those lifts as sets, first lift first, up to each one's most;
   *  3. and only then to the template's extra lifts, on the same two rules.
   * So a short session is fewer lifts on full sets, and a long one is more sets before it is
   * more lifts. It was the reverse: every lift kept, each shaved to two sets.
   */
  function buildOne(key, variant, ctx) {
    var tpl = TEMPLATES[key];
    var usedHere = {};
    var items = [];
    var sets = 0;

    /**
     * The lift a row would be here, or null: not for this lifter, no time for it, or no kit.
     * [quiet] for a row the template never promised: nothing is "left out" that was never in.
     */
    function offer(s, quiet) {
      var slot = SLOTS[s[0]];
      if (ctx.avoid[slot.area]) return null;
      // Less of this one: a set off each of its lifts rather than one of them taken away.
      var less = ctx.less[slot.area] ? 1 : 0;
      var n = Math.max(MIN_SETS, s[2] - less);
      var most = Math.max(n, s[3] - less);
      if (items.length >= MIN_SLOTS && sets + n > ctx.cap) return null;

      var free = slot.picks.filter(function (c) {
        return ctx.kit[c[1]] && !usedHere[c[0] + '|' + c[1]] && ctx.byKey[c[0] + '|' + c[1]];
      });
      if (!free.length) { if (!quiet) ctx.skipped[slot.label] = true; return null; }
      // In the first year the vertical pull starts on what the kit has that is not a pull-up.
      if (s[0] === 'vpull' && ctx.first) {
        free = free.filter(function (c) { return c[1] !== 'Bodyweight'; })
          .concat(free.filter(function (c) { return c[1] === 'Bodyweight'; }));
      }
      var pick = free[Math.min(variant, free.length - 1)];
      // A first year does its main lifts at 8 to 12, whichever template it is in.
      var clsKey = ctx.first && s[1] === 'P' ? 'N' : s[1];
      var cls = CLASS[clsKey];
      var range = pick[1] === 'Bodyweight' ? cls.bw : cls;
      var heavy = clsKey === 'P' || clsKey === 'N';
      // Warm-ups are for the lift that opens the session and for a heavy one after it.
      var warm = heavy ? (items.length === 0 ? 3 : 1) : (clsKey === 'S' && items.length === 0 ? 1 : 0);
      return {
        key: pick[0] + '|' + pick[1], sets: n, most: most, lo: range.lo, hi: range.hi, rir: ctx.level.rir,
        warm: warm, rest: cls.rest, held: !!less,
      };
    }
    function take(it) {
      if (!it) return;
      usedHere[it.key] = true;
      items.push(it);
      sets += it.sets;
    }

    // The three lifts every session has may not fit a very short one on their own sets: then
    // they give sets back, one at a time from the last lift forward, down to two each.
    function fit() {
      var gave = true;
      while (sets > ctx.cap && gave) {
        gave = false;
        for (var o = items.length - 1; o >= 0 && sets > ctx.cap; o--) {
          if (items[o].sets > MIN_SETS) { items[o].sets -= 1; sets -= 1; gave = true; }
        }
      }
    }

    var rows = slotsFor(tpl, ctx.focus);
    var waiting = [];                                  // rows the clock had no room for
    rows.forEach(function (s) { var it = offer(s); if (it) take(it); else waiting.push(s); });
    // A session is three lifts or it is not one. Where the lifter skips areas the rows alone may
    // not come to three, and the template's extras make it up before anything is counted.
    var own = tpl.extra.filter(function (s) {
      if (items.length >= MIN_SLOTS) return true;
      var it = offer(s);
      if (it) take(it);
      return !it;
    });
    fit();
    // WHAT CAN STILL COME IN, when the week has time over and a muscle is short: the rows that
    // did not fit, the template's own extras, and then one lift for any other movement of the
    // areas this session trains - a leg extension on a leg day, a rear-delt raise on an upper
    // day. Two at most beyond the rows, so that a long session is not ten small lifts.
    var extra = waiting.concat(own).map(function (s) { return { row: s, quiet: false }; });
    // Not in a first year's own sessions: those are the same five lifts, so that they are learnt.
    if (!tpl.same) Object.keys(SLOTS).forEach(function (k) {
      if (tpl.areas.indexOf(SLOTS[k].area) < 0) return;
      if (rows.concat(tpl.extra).some(function (s) { return s[0] === k; })) return;
      extra.push({ row: COMPOUND[k] ? [k, 'S', 3, 4] : [k, 'I', 2, 3], quiet: true });
    });
    var added = 0;
    return {
      items: items,
      room: function () { return ctx.cap - sets; },
      /** One more or one fewer set on a lift that is in. */
      set: function (it, by) { it.sets += by; sets += by; },
      /** The template's extra lifts that could still come in, each as the lift it would be. */
      offers: function () {
        var out = [];
        if (added >= EXTRA_LIFTS) return out;
        extra.forEach(function (x) { var it = offer(x.row, x.quiet); if (it) out.push({ x: x, it: it }); });
        return out;
      },
      add: function (o) { take(o.it); extra.splice(extra.indexOf(o.x), 1); added += 1; },
    };
  }

  /**
   * THE SETS FOLLOW THE MUSCLE (30 December 2026, Filip: "sets laten volgen wat de spier nodig
   * heeft"). Each session is built at its own row's sets; what the clock leaves after that is
   * handed out over the WEEK, a set at a time:
   *
   *   - to the lift whose muscle stands lowest against the bottom of its range;
   *   - never to a lift that would push a muscle the week is judged on past the top of its range;
   *   - more sets before more lifts: a new lift comes in only when no lift that is in can take a
   *     set, two at most, for a movement of the areas the session trains;
   *   - and before any of that, a muscle that the rows alone put over its range gives sets back,
   *     one from the last lift that trains it, never from the lift that opens the session.
   *
   * It counts as the app's card counts: a full set for every main muscle a lift names, half for
   * each of the others, over the week as it is trained ([weights]). In half sets, so that nothing
   * here is a fraction and the Kotlin twin cannot round differently.
   */
  function balance(builds, weights, ctx) {
    var have = {};
    function reach(key) {
      var r = ctx.byKey[key];
      return { full: [r.g].concat(r.ms || []), half: r.s || [] };
    }
    function count(key, sets, w) {
      var m = reach(key);
      m.full.forEach(function (g) { have[g] = (have[g] || 0) + 2 * sets * w; });
      m.half.forEach(function (g) { have[g] = (have[g] || 0) + sets * w; });
    }
    builds.forEach(function (b, t) { b.items.forEach(function (it) { count(it.key, it.sets, weights[t]); }); });
    function low(g) { return TARGETS[g] ? 2 * TARGETS[g][0] : 0; }
    function high(g) { return TARGETS[g] ? 2 * TARGETS[g][1] : Infinity; }

    // 1. What the rows alone put over its range comes down: the last lift that trains it gives a
    //    set back. Never the lift that opens the session, never below two sets, and never so
    //    that a muscle the week is judged on falls under its own range.
    for (var guard = 0; guard < 400; guard++) {
      var cut = null;
      for (var t = builds.length - 1; t >= 0 && !cut; t--) {
        var w = weights[t];
        if (!w) continue;
        for (var i = builds[t].items.length - 1; i >= 1 && !cut; i--) {
          var it = builds[t].items[i];
          if (it.sets <= MIN_SETS) continue;
          var m = reach(it.key);
          var over = m.full.some(function (g) { return JUDGED[g] && (have[g] || 0) > high(g); });
          var safe = m.full.every(function (g) { return !JUDGED[g] || (have[g] || 0) - 2 * w >= low(g); });
          if (over && safe) cut = { t: t, it: it };
        }
      }
      if (!cut) break;
      builds[cut.t].set(cut.it, -1);
      count(cut.it.key, -1, weights[cut.t]);
    }

    // 2. What the clock leaves goes where a muscle stands lowest.
    for (guard = 0; guard < 400; guard++) {
      var best = null, bestNew = null;
      builds.forEach(function (b, t) {
        var w = weights[t];
        if (!w) return;
        function weigh(it, sets, fresh, o) {
          if (b.room() < sets) return;
          var m = reach(it.key);
          var fits = m.full.every(function (g) { return !JUDGED[g] || (have[g] || 0) + 2 * sets * w <= high(g); }) &&
            m.half.every(function (g) { return !JUDGED[g] || (have[g] || 0) + sets * w <= high(g); });
          if (!fits) return;
          // The lowest of the main muscles the week is judged on, as have / low: compared across
          // lifts without dividing. A lift for a muscle the card passes no verdict on - a shrug,
          // a wrist curl - is not what spare time is for.
          var g0 = null;
          m.full.forEach(function (g) {
            if (!JUDGED[g]) return;
            if (g0 === null || (have[g] || 0) * low(g0) < (have[g0] || 0) * low(g)) g0 = g;
          });
          if (g0 === null) return;
          var c = { t: t, it: it, o: o, sets: sets, fresh: fresh, n: have[g0] || 0, d: low(g0) };
          // More sets before more lifts: a new lift is weighed only against other new lifts,
          // and is taken only in a round where no lift that is in could take a set.
          var now = fresh ? bestNew : best;
          if (!now || c.n * now.d < now.n * c.d) { if (fresh) bestNew = c; else best = c; }
        }
        b.items.forEach(function (it) { if (it.sets < it.most && !it.held) weigh(it, 1, false, null); });
        b.offers().forEach(function (o) { if (!o.it.held) weigh(o.it, o.it.sets, true, o); });
      });
      if (!best) best = bestNew;
      if (!best) break;
      if (best.fresh) { builds[best.t].add(best.o); count(best.it.key, best.it.sets, weights[best.t]); }
      else { builds[best.t].set(best.it, 1); count(best.it.key, 1, weights[best.t]); }
    }
  }

  function plan(answers, library) {
    var a = answers || {};
    var days = Math.max(1, Math.min(6, a.days || 3));
    var kit = {};
    (a.kit && a.kit.length ? a.kit : ['Barbell', 'Dumbbell', 'Cable', 'Machine', 'Bodyweight'])
      .forEach(function (e) { kit[e] = true; });
    var avoid = {}, less = {};
    (a.avoid || []).forEach(function (x) { if (x) avoid[x] = true; });
    (a.less || []).forEach(function (x) { if (x && !avoid[x]) less[x] = true; });
    // One string was the old shape of this answer, when only one area could be pushed.
    var focus = a.focus ? (typeof a.focus === 'string' ? [a.focus] : a.focus)
      : (a.emphasis ? [a.emphasis] : []);
    focus = focus.filter(function (x) { return x && !avoid[x] && !less[x]; });

    var byKey = {};
    library.forEach(function (r) { byKey[r.n + '|' + r.e] = r; });

    var ctx = {
      kit: kit, avoid: avoid, less: less, byKey: byKey,
      focus: focus,
      level: LEVEL[a.level] || LEVEL.some,
      first: a.level === 'new',
      cap: Math.floor((a.minutes || 60) / MIN_PER_SET),    // working sets the clock allows
      skipped: {},                                         // slot label -> nothing your kit can do
    };

    var split = (ctx.first && FIRST_YEAR[days]) || SPLITS[days];

    // Which of the split's templates still hold a session. The lift count does not depend on
    // the variant - the same slots are filled either way - so one build per template answers it.
    var keys = [];
    split.forEach(function (d) { if (keys.indexOf(d[0]) < 0) keys.push(d[0]); });
    var viable = keys.filter(function (k) { return buildOne(k, 0, ctx).items.length >= MIN_SLOTS; });
    // By name, and only a name no day is left to carry: three full-body sessions are three
    // templates under one name, and one of them going is not "no Full body".
    var dropped = [];
    keys.forEach(function (k) {
      if (viable.indexOf(k) >= 0) return;
      var held = viable.some(function (v) { return TITLE[v] === TITLE[k]; });
      if (!held && dropped.indexOf(TITLE[k]) < 0) dropped.push(TITLE[k]);
    });

    // Every day you said you had keeps a workout. A day whose own template no longer holds one
    // goes to the templates that do, taking the next variant so it is not a session repeated.
    var next = {};
    split.forEach(function (d) { next[d[0]] = Math.max(next[d[0]] || 0, d[1] + 1); });
    var picked = [];
    var sub = 0;
    split.forEach(function (d) {
      if (viable.indexOf(d[0]) >= 0) { picked.push([d[0], d[1]]); return; }
      if (!viable.length) return;                          // nothing in the split survives
      var k = viable[sub++ % viable.length];
      picked.push([k, next[k]++]);
    });

    // A day is called Push when it is the only one of that name and Push A when it is not. By
    // name and not by template: Push A and Push B are two templates, and so are the three
    // full-body days.
    var count = {};
    picked.forEach(function (d) { count[TITLE[d[0]]] = (count[TITLE[d[0]]] || 0) + 1; });
    var nth = {};
    var names = picked.map(function (d) {
      var t = TITLE[d[0]];
      if (count[t] === 1) return t;
      nth[t] = (nth[t] || 0) + 1;
      return t + ' ' + String.fromCharCode(64 + nth[t]);
    });

    var out = { name: SPLIT_NAME[days], unit: a.unit || 'kg', block: null, templates: [], lifts: {}, seq: 0, sessions: days };
    var exOf = {};                                   // name|equip -> exercise id, shared program-wide
    ctx.skipped = {};                                // the trial builds have had their say

    var builds = picked.map(function (d) { return buildOne(d[0], d[1], ctx); });

    // A whole round that repeats an earlier one is one round. With one kind of equipment a second
    // Upper is the first Upper under another letter; the week then goes round the rounds that
    // differ. Asked of the sessions at their rows' own sets, before the week's sets are handed
    // out, so that two days that are the same lifts stay the same day.
    var kinds = picked.map(function (d) { return TITLE[d[0]]; });
    var cycle = kinds.filter(function (k, i) { return kinds.indexOf(k) === i; }).length;
    var clean = kinds.length % cycle === 0 && kinds.every(function (k, i) { return k === kinds[i % cycle]; });
    var body = builds.map(function (b) {
      return JSON.stringify(b.items.map(function (it) { return [it.key, it.sets, it.lo, it.hi, it.warm, it.rest]; }));
    });
    var keep = [];
    if (clean) {
      var roundsKept = [];
      for (var q = 0; q < kinds.length; q += cycle) {
        var round = body.slice(q, q + cycle).join('|');
        if (roundsKept.indexOf(round) >= 0) continue;
        roundsKept.push(round);
        for (var w = q; w < q + cycle; w++) keep.push(w);
      }
    } else {
      body.forEach(function (b, i) { keep.push(i); });
    }
    if (keep.length < builds.length) {
      var left = {}, seen = {};
      keep.forEach(function (i) { left[kinds[i]] = (left[kinds[i]] || 0) + 1; });
      names = keep.map(function (i) {
        var k = kinds[i];
        seen[k] = (seen[k] || 0) + 1;
        return left[k] === 1 ? k : k + ' ' + String.fromCharCode(64 + seen[k]);
      });
      builds = keep.map(function (i) { return builds[i]; });
    }

    // How often each workout comes round in a week of the days answered.
    var weights = builds.map(function () { return 0; });
    for (var s = 0; s < days && builds.length; s++) weights[s % builds.length] += 1;
    balance(builds, weights, ctx);

    builds.forEach(function (b, i) {
      var items = b.items.map(function (it) {
        if (!exOf[it.key]) {
          out.seq += 1;
          exOf[it.key] = 'x' + out.seq;
          out.lifts[exOf[it.key]] = byKey[it.key];
        }
        return {
          exId: exOf[it.key], sets: it.sets, lo: it.lo, hi: it.hi, rir: it.rir,
          warm: it.warm, rest: it.rest,
        };
      });
      out.seq += 1;
      out.templates.push({ id: 't' + out.seq, name: names[i], items: items });
    });

    if (dropped.length) {
      var base = [];
      out.templates.forEach(function (t) {
        var b = t.name.replace(/ [A-Z]$/, '');
        if (base.indexOf(b) < 0) base.push(b);
      });
      out.name = base.join(' / ') || 'Program';
    }

    if (a.weeks) out.block = { startDay: todayDay(), weeks: a.weeks };

    out.skipped = Object.keys(ctx.skipped);
    out.dropped = dropped;
    return out;
  }

  var api = {
    plan: plan, todayDay: todayDay, volume: volume, week: week, TARGETS: TARGETS,
    SLOTS: SLOTS, TEMPLATES: TEMPLATES, SPLITS: SPLITS, CLASS: CLASS, LEVEL: LEVEL, EMPHASIS: EMPHASIS,
    TITLE: TITLE, MIN_SLOTS: MIN_SLOTS,
  };
  root.REGOL = root.REGOL || {};
  root.REGOL.plan = plan;
  root.REGOL.volume = volume;
  root.REGOL.week = week;
  root.REGOL.planner = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
