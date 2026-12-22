#!/usr/bin/env node
'use strict';
/**
 * Create benchmark problem folders from recent LeetCode contests (questions 2-4).
 * For each problem it downloads the statement and the Java starter code from
 * LeetCode's public GraphQL endpoint and writes:
 *   bench/problems/<slug>/meta.json, statement.md, starter.txt
 * Statements stay on your machine (statement.md and starter.txt are git-ignored).
 *
 *   node scripts/fetch-leetcode.js            # until 100 usable problems exist
 *   node scripts/fetch-leetcode.js --target 3 # just a few, to try it out
 *
 * Problems are skipped automatically when they are premium, interactive,
 * "design a class" problems, use unsupported node types, or accept "any" valid answer.
 */
const fs = require('fs');
const path = require('path');
const { PROBLEMS, args, writeJson } = require('./lib');

// Newest first. Questions 2, 3 and 4 of each contest, as [number, title].
const CONTESTS = [
  ['weekly-contest-533', [[4149, 'Sum of Subarray Extremum Ratios III'], [4150, 'Count Good Arrays'], [4151, 'Sum of Subarray Extremum Ratios IV']]],
  ['biweekly-contest-198', [[4145, 'Count Subarrays With Exactly Two Equal Endpoints'], [4146, 'Maximum Score With Switching and Decay Penalties I'], [4147, 'Sum of Subarray Extremum Ratios II']]],
  ['weekly-contest-532', [[4140, 'Count Pairs With Equal Digit Sum and Index Gap'], [4141, 'Longest Subsequence With Prime Differences II'], [4142, 'Smallest Balanced Split Queries']]],
  ['weekly-contest-531', [[4135, 'Minimum Steps to Target Cell'], [4136, 'Minimum Operations to Make Array Palindromic'], [4137, 'Sort Array Using Prefix Reversals II']]],
  ['biweekly-contest-197', [[4131, 'Decrypt the Message'], [4132, 'Valid Prefix Sum Rearrangement'], [4133, 'Longest Mirror Subsequence']]],
  ['weekly-contest-530', [[4126, 'Count Valid K-Distance Strings'], [4127, 'Maximum Billboard Revenue'], [4128, 'Weighted Range Sum Queries']]],
  ['weekly-contest-529', [[4121, 'Minimum Cost to Make All Array Elements Equal'], [4122, 'Earliest Signal Activation Times'], [4123, 'Minimum Cost to Delete Array']]],
  ['biweekly-contest-196', [[4117, 'Minimum Range After Sum Operations'], [4118, 'Minimum Operations to Make Mountain Array I'], [4119, 'Minimum Set Bits in a Valid Integer']]],
  ['weekly-contest-528', [[4112, 'Maximize Score After Zeroing Subtrees'], [4113, 'Game of Divisible Sums'], [4114, 'Count Consistent Subarrays II']]],
  ['weekly-contest-527', [[4107, 'Count Valid Suffix Sorts I'], [4108, 'Minimum Cost to Make Red Nodes Connected'], [4109, 'Count Valid Suffix Sorts II']]],
  ['biweekly-contest-195', [[4103, 'Remove Elements by Type and Color'], [4104, 'Count Valid Substrings II'], [4105, 'Repeated String Match II']]],
  ['weekly-contest-526', [[4098, 'Minimize the Maximum Value of GCD-Connected Array'], [4099, 'Minimum Operations to Sort With Locked Indices'], [4100, 'Minimum Cost Path With Even XOR Parity']]],
  ['weekly-contest-525', [[4093, 'Maximize Sum After At Most K Digit Rearrangements'], [4094, 'Count Frequency Staircase Subarrays I'], [4095, 'Count Frequency Staircase Subarrays II']]],
  ['biweekly-contest-194', [[4089, 'Count Subarrays With Loose Bounds'], [4090, 'Count Magical Substring Pairs I'], [4091, 'Count Magical Substring Pairs II']]],
  ['weekly-contest-524', [[4084, 'Last Visited Cell in a Directional Grid'], [4085, 'Find Root of a Colored Tree'], [4086, 'Minimum Interval Selection to Cover Target Intervals']]],
  ['weekly-contest-523', [[4079, 'Prime Subset Selection I'], [4080, 'Design Bus Seat Booking System'], [4081, 'Prime Subset Selection II']]],
  ['biweekly-contest-193', [[4075, 'Longest Resilient Subarray I'], [4076, 'Longest Resilient Subarray II'], [4077, 'Minimize Inversions in a Prefix Tree']]],
  ['weekly-contest-522', [[4071, 'Minimum Rotations to Dial a Number II'], [4072, 'Maximum Alternating Subarray Sum With One Deletion'], [4073, 'Count Good Strings']]],
  ['weekly-contest-521', [[4066, 'Maximum Equal Adjacent Pairs After at Most One Replacement'], [4067, 'Longest Subarray With Restricted Pair Sums'], [4068, 'Maximize Meeting Earnings with Idle Gaps']]],
  ['biweekly-contest-192', [[4062, 'Transform Array Using Pair Operations'], [4063, 'Longest Subarray Divisible by K with At Most One Negation I'], [4064, 'Longest Subarray Divisible by K with At Most One Negation II']]],
  ['weekly-contest-520', [[4057, 'Number of Intersecting Interval Pairs II'], [4058, 'Maximum Pulse Value After One Subarray Rotation'], [4059, 'Lexicographically Largest Power Array']]],
  ['weekly-contest-519', [[4053, 'Minimum Operations to Make Every Element Palindromic'], [4054, 'Count Shadow Pairs I'], [4055, 'Count Shadow Pairs II']]],
  ['biweekly-contest-191', [[4049, 'Count Values With Equally Spaced Occurrences II'], [4050, 'Minimum Days to Score Exactly N Points'], [4051, 'Count Subarrays with Distant Sums']]],
  ['weekly-contest-518', [[4044, 'Count Good Cyclic Rotations'], [4045, 'Count Robot Groups'], [4046, 'Minimum Cost Path With At Most K Turns']]],
  ['weekly-contest-517', [[4039, 'Sum of Decoded Numbers'], [4040, 'Minimum Operations to Form Subset Sum I'], [4041, 'Minimum Operations to Form Subset Sum II']]],
  ['biweekly-contest-190', [[4035, 'Maximum Valid Split Positions I'], [4036, 'Lexicographically Largest String After Pair Transformations'], [4037, 'Maximum Valid Split Positions II']]],
  ['weekly-contest-516', [[4031, 'Find All Numbers Disappeared in an Array II'], [4032, 'Longest Subarray With at Most K Distinct Prime Factors'], [4033, 'Valid K-Unique Subarrays I']]],
  ['weekly-contest-515', [[4025, 'Minimize the Maximum Waiting Time at Synchronized Traffic Lights'], [4026, 'Maximum Gap Between Stations'], [4027, 'Elevator Requests III']]],
  ['biweekly-contest-189', [[4021, 'Minimum Operations to Make a Rotated Palindrome I'], [4022, 'K-th Digit in Infinite String'], [4023, 'Elevator Requests II']]],
  ['weekly-contest-514', [[4015, 'Weighted Sum of a Tree'], [4016, 'Maximum Area of Two Non-Overlapping Square Submatrices'], [4017, 'Peaks in Array II']]],
  ['weekly-contest-513', [[4011, 'Count Subarrays With Even Odd Ratio I'], [4012, 'Count of Unfinished Tasks After Each Shift'], [4013, 'Count Subarrays With Even Odd Ratio II']]],
  ['biweekly-contest-188', [[4007, 'Widest Possible Fence'], [4008, 'Minimum Initial Strength to Defeat All Monsters'], [4009, 'Minimum Possible Maximum Waiting Time']]],
  ['weekly-contest-512', [[4001, 'Aggregate Two Time Series'], [4002, 'Count Valid Sequences'], [4003, 'Minimum Cost Path with Alternating Directions III']]],
  ['weekly-contest-511', [[3997, 'Count Dominant Nodes in a Binary Tree'], [3998, 'Transform Binary String Using Subsequence Sort'], [3999, 'Minimum Number of String Groups Through Transformations']]],
  ['biweekly-contest-187', [[3993, 'Maximum Value of an Alternating Sequence'], [3994, 'Minimum Adjacent Swaps to Partition Array'], [3995, 'Minimum Cost to Convert String III']]],
  ['weekly-contest-510', [[3987, 'Minimum Total Cost to Process All Elements'], [3988, 'Create Grid With Exactly K Paths I'], [3989, 'Maximum Consistent Columns in a Grid']]],
  ['weekly-contest-509', [[3983, 'Subsequence After One Replacement'], [3984, 'Divisible Game'], [3985, 'Palindromic Subarray Sum']]],
  ['biweekly-contest-186', [[3979, 'Maximum Valid Pair Sum'], [3980, 'Minimum Operations to Transform Binary String'], [3981, 'Count Distinct Ways to Form Target from Two Strings']]],
  ['weekly-contest-508', [[3975, 'Filter Occupied Intervals'], [3976, 'Maximum Subarray Sum After Multiplier'], [3977, 'Minimum Time to Reach Target With Limited Power']]],
  ['weekly-contest-507', [[3969, 'Valid Subarrays With Matching Sum Digits I'], [3970, 'Shortest Path With At Most K Consecutive Identical Characters'], [3971, 'Maximum Total Value']]],
  ['biweekly-contest-185', [[3964, 'Minimum Lights to Illuminate a Road'], [3965, 'Finish Time of Tasks I'], [3966, 'Count Good Integers in a Range']]],
  ['weekly-contest-506', [[3960, 'Frequency Balance Subarray'], [3961, 'Maximize Sum of Device Ratings'], [3962, 'Maximum Subarray Sum After at Most K Swaps']]],
  ['weekly-contest-505', [[3955, 'Valid Binary Strings With Cost Limit'], [3956, 'Maximum Sum of M Non-Overlapping Subarrays I'], [3957, 'Maximum Sum of M Non-Overlapping Subarrays II']]],
  ['biweekly-contest-184', [[3951, 'Minimum Energy to Maintain Brightness'], [3952, 'Maximum Total Value of Covered Indices'], [3953, 'Maximum Score with Co-Prime Element']]],
];

const QUERY = `query questionData($titleSlug: String!) {
  question(titleSlug: $titleSlug) {
    questionFrontendId title titleSlug difficulty isPaidOnly content
    codeSnippets { langSlug code }
  }
}`;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function slugify(title) {
  return title.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function folderName(contest, q) {
  const m = /^(weekly|biweekly)-contest-(\d+)$/.exec(contest);
  return `lc-${m[1] === 'weekly' ? 'w' : 'b'}${m[2]}-q${q}`;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', le: '<=', ge: '>=', ne: '!=', times: 'x', minus: '-', hellip: '...', rarr: '->', larr: '<-', ndash: '-', mdash: '-', lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"' };

function decode(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => (ENT[n.toLowerCase()] !== undefined ? ENT[n.toLowerCase()] : m));
}

/** LeetCode statement HTML -> readable plain text (keeps examples and constraints). */
function htmlToText(html) {
  let s = String(html || '');
  s = s.replace(/\r/g, '');
  s = s.replace(/<sup>\s*([^<]*?)\s*<\/sup>/gi, '^$1');
  s = s.replace(/<sub>\s*([^<]*?)\s*<\/sub>/gi, '_$1');
  s = s.replace(/<img[^>]*alt="([^"]*)"[^>]*>/gi, ' [image: $1] ').replace(/<img[^>]*>/gi, ' [image] ');
  s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => '\n' + inner.replace(/<[^>]+>/g, '') + '\n');
  s = s.replace(/<li[^>]*>/gi, '\n- ');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|ul|ol|h\d|li|tr|table)>/gi, '\n');
  s = s.replace(/<(p|div|ul|ol|h\d|tr|table)[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = decode(s);
  s = s.replace(/[ \t\u00a0]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t\u00a0]{2,}/g, ' ');
  return s.trim();
}

const ANY_ANSWER = /\b(return|output|print)\s+any\b|\bany of them\b|\bany (one )?valid\b|\bany such\b|\bmultiple (valid |possible |correct )?answers\b|\bany possible answer\b/i;

/** Why a problem cannot be used, or null if it is fine. */
function rejectReason(q, javaCode) {
  if (!q) return 'not found on LeetCode';
  if (q.isPaidOnly) return 'premium problem';
  if (!javaCode) return 'no Java starter code';
  if (!/\bclass\s+Solution\b/.test(javaCode)) return '"design a class" problem (not supported)';
  const text = htmlToText(q.content);
  if (!text) return 'statement not available';
  if (/\binteractive\b/i.test(text)) return 'interactive problem';
  if (ANY_ANSWER.test(text)) return 'accepts any valid answer (needs a custom checker)';
  const stripped = javaCode.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  if (/\bNode\b/.test(stripped) && !/\b(ListNode|TreeNode)\b/.test(stripped)) return 'uses a custom Node type (not supported)';
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchQuestion(slug, fetchImpl) {
  for (let attempt = 0; attempt < 4; attempt++) {
    let res;
    try {
      res = await fetchImpl('https://leetcode.com/graphql/', {
        method: 'POST',
        headers: { 'content-type': 'application/json', referer: `https://leetcode.com/problems/${slug}/`, origin: 'https://leetcode.com', 'user-agent': UA },
        body: JSON.stringify({ operationName: 'questionData', variables: { titleSlug: slug }, query: QUERY }),
      });
    } catch (e) {
      if (attempt === 3) throw new Error('network error: ' + e.message);
      await sleep(3000 * (attempt + 1));
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      await sleep(5000 * (attempt + 1));
      continue;
    }
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 160)}`);
    let j;
    try { j = JSON.parse(text); } catch (e) { throw new Error('LeetCode returned a non-JSON page (blocked?): ' + text.slice(0, 120)); }
    return j && j.data ? j.data.question : null;
  }
  throw new Error('LeetCode kept refusing (rate limit). Wait a few minutes and run the script again; finished problems are kept.');
}

async function main(argv, fetchImpl = globalThis.fetch) {
  const a = args(argv);
  const target = a.target ? Number(a.target) : 100;
  fs.mkdirSync(PROBLEMS, { recursive: true });
  const existing = () => fs.readdirSync(PROBLEMS).filter((d) => {
    const st = path.join(PROBLEMS, d, 'statement.md');
    return d.startsWith('lc-') && fs.existsSync(st) && fs.readFileSync(st, 'utf8').trim();
  });
  const skipped = [];
  let made = 0;
  console.log(`Fetching LeetCode contest problems (questions 2-4) until ${target} usable problems exist.\n`);
  for (const [contest, qs] of CONTESTS) {
    for (let k = 0; k < qs.length; k++) {
      if (existing().length >= target) break;
      const [num, title] = qs[k];
      const qn = k + 2;
      const folder = folderName(contest, qn);
      const dir = path.join(PROBLEMS, folder);
      if (fs.existsSync(path.join(dir, 'statement.md')) && fs.readFileSync(path.join(dir, 'statement.md'), 'utf8').trim()) continue;
      const slug = slugify(title);
      let q;
      try {
        q = await fetchQuestion(slug, fetchImpl);
      } catch (e) {
        console.log(`✗ ${folder} ${title}: ${e.message}`);
        if (/blocked|refusing|network/.test(e.message)) { console.log('\nStopping. Run the same command again later to continue.'); return summary(); }
        continue;
      }
      const java = q && q.codeSnippets ? (q.codeSnippets.find((c) => c.langSlug === 'java') || {}).code : null;
      const why = rejectReason(q, java);
      if (why) {
        skipped.push(`${folder} ${title}: ${why}`);
        console.log(`- skip ${folder} ${title}: ${why}`);
        await sleep(800);
        continue;
      }
      if (q.questionFrontendId && String(q.questionFrontendId) !== String(num)) console.log(`  note: ${title} has number ${q.questionFrontendId} (expected ${num})`);
      fs.mkdirSync(dir, { recursive: true });
      writeJson(path.join(dir, 'meta.json'), {
        slug: folder,
        title: `${q.questionFrontendId}. ${q.title}`,
        url: `https://leetcode.com/problems/${q.titleSlug}/`,
        source: 'leetcode.com',
        contest,
        question: qn,
        difficulty: String(q.difficulty || '').toLowerCase(),
        date: '',
        language: 'java',
        ioMode: 'fn',
      });
      fs.writeFileSync(path.join(dir, 'statement.md'), `# ${q.questionFrontendId}. ${q.title}\n\n${htmlToText(q.content)}\n`);
      fs.writeFileSync(path.join(dir, 'starter.txt'), java.trim() + '\n');
      made++;
      console.log(`✓ ${folder}  ${q.questionFrontendId}. ${q.title} (${String(q.difficulty).toLowerCase()})  [${existing().length}/${target}]`);
      await sleep(1200);
    }
    if (existing().length >= target) break;
  }
  return summary();

  function summary() {
    const have = existing().length;
    console.log(`\nDone: ${made} new problem folders, ${have} usable problems in total, ${skipped.length} skipped.`);
    if (have < target) console.log(`Only ${have} of ${target} found. Run again later, or add more contests to the list.`);
    else console.log('Next: npm run bench:collect');
    return { made, have, skipped };
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { htmlToText, rejectReason, slugify, folderName, main, CONTESTS };