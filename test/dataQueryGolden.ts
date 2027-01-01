import type { QueryCell } from "../src/shared/dataQuery";
import type { ScratchTable } from "../src/worker/queryScratch";

/*
 * A small made-up group and questions about it whose answers were worked out by hand. `today` is the
 * day the questions are asked on. Each has a query that gives the answer: the unit test runs those, and
 * a model's own query for the same question must give the same total (and the same lines, where given).
 */
interface Golden {
  question: string;
  sql: string;
  total: number;
  lines?: QueryCell[][];
}

const members: QueryCell[][] = [
  ["m1", "Amy", "2026-03-02"],
  ["m2", "Ben", "2026-03-02"],
  ["m3", "Cat", "2026-06-15"],
  ["m4", "Dan", "2026-09-01"],
  ["m5", "Eve", "2026-10-29"],
  ["m6", "Fay", "2026-10-30"],
  ["m7", "Gus", "2026-11-20"],
  ["m8", "Hal", "2026-12-10"],
];
// Saturdays at North Gym, Wednesdays at South Courts; event 9 is still to come.
const events: QueryCell[][] = [
  [1, "2026-10-03", 6, "09:00", "11:00", "North Gym", 1],
  [2, "2026-10-28", 3, "19:00", "21:00", "South Courts", 1],
  [3, "2026-11-07", 6, "09:00", "11:00", "North Gym", 1],
  [4, "2026-11-25", 3, "19:00", "21:00", "South Courts", 1],
  [5, "2026-12-05", 6, "09:00", "11:00", "North Gym", 1],
  [6, "2026-12-12", 6, "09:00", "11:00", "North Gym", 1],
  [7, "2026-12-16", 3, "19:00", "21:00", "South Courts", 1],
  [8, "2026-12-26", 6, "09:00", "11:00", "North Gym", 1],
  [9, "2027-01-02", 6, "09:00", "11:00", "North Gym", 0],
];
const S = (event: number, member: string, guest = 0, came = 1): QueryCell[] => [event, member, guest, came];
const signups: QueryCell[][] = [
  S(1, "m1"), S(1, "m2"), S(1, "m3"),
  S(2, "m1"), S(2, "m4"),
  S(3, "m1"), S(3, "m2"), S(3, "m3"), S(3, "m5", 0, 0),
  S(4, "m1"), S(4, "m1", 1), S(4, "m4"),
  S(5, "m1"), S(5, "m2"), S(5, "m7"),
  S(6, "m1"), S(6, "m2"), S(6, "m3", 0, 0), S(6, "m7"), S(6, "m7", 1),
  S(7, "m1"), S(7, "m4"),
  S(8, "m1"), S(8, "m2"), S(8, "m7"), S(8, "m8", 0, 0),
  S(9, "m1"), S(9, "m6"), S(9, "m8"),
]; // biome-ignore format: one event to a line

const CAME = "s.guest = 0 AND s.came = 1 AND e.held = 1";
const played = (where = "") =>
  `(SELECT count(*) FROM signups s JOIN events e ON e.id = s.event_id WHERE s.member_id = m.id AND ${CAME}${where})`;

export const GOLDEN: { today: string; tables: ScratchTable[]; questions: Golden[] } = {
  today: "2027-01-01",
  tables: [
    { name: "members", columns: ["id", "name", "joined_on"], rows: members },
    { name: "events", columns: ["id", "date", "weekday", "start_time", "end_time", "venue", "held"], rows: events },
    { name: "signups", columns: ["event_id", "member_id", "guest", "came"], rows: signups },
  ],
  questions: [
    {
      // Eve was marked absent at her only event; the 30th itself is not "before".
      question: "10月30号之前入群的人里面一次都没打过球的，有几个？",
      sql: `SELECT m.name, m.joined_on FROM members m WHERE m.joined_on < '2026-10-30' AND ${played()} = 0`,
      total: 1,
      lines: [["Eve", "2026-10-29"]],
    },
    {
      question: "10月30号以后入群的有几个人？",
      sql: "SELECT name FROM members WHERE joined_on >= '2026-10-30'",
      total: 3,
    },
    {
      question: "上个月有哪些人打球超过三次？",
      sql: `SELECT m.name, ${played(" AND e.date BETWEEN '2026-12-01' AND '2026-12-31'")} AS n FROM members m WHERE n > 3 ORDER BY n DESC`,
      total: 1,
      lines: [["Amy", 4]],
    },
    {
      question: "上个月打球三次以上的有谁？",
      sql: `SELECT m.name, ${played(" AND e.date BETWEEN '2026-12-01' AND '2026-12-31'")} AS n FROM members m WHERE n >= 3 ORDER BY n DESC, m.name`,
      total: 3,
      lines: [
        ["Amy", 4],
        ["Ben", 3],
        ["Gus", 3],
      ],
    },
    {
      question: "谁两个月没来了？",
      sql: `SELECT m.name FROM members m WHERE ${played(" AND e.date >= '2026-11-01'")} = 0 ORDER BY m.name`,
      total: 3,
      lines: [["Eve"], ["Fay"], ["Hal"]],
    },
    {
      question: "从来没来打过球的有哪些人？",
      sql: `SELECT m.name FROM members m WHERE ${played()} = 0 ORDER BY m.name`,
      total: 3,
      lines: [["Eve"], ["Fay"], ["Hal"]],
    },
    {
      question: "入群以来谁来得最多？前三名",
      sql: `SELECT m.name, ${played()} AS n FROM members m ORDER BY n DESC, m.name LIMIT 3`,
      total: 3,
      lines: [
        ["Amy", 8],
        ["Ben", 5],
        ["Dan", 3],
      ],
    },
    {
      question: "谁报了名没来的次数最多？",
      sql: `SELECT m.name, count(*) AS n FROM signups s JOIN events e ON e.id = s.event_id JOIN members m ON m.id = s.member_id
            WHERE s.guest = 0 AND s.came = 0 AND e.held = 1 GROUP BY m.id ORDER BY n DESC, m.name`,
      total: 3,
      lines: [
        ["Cat", 1],
        ["Eve", 1],
        ["Hal", 1],
      ],
    },
    {
      question: "谁带过朋友？",
      sql: `SELECT m.name, count(*) AS n FROM signups s JOIN events e ON e.id = s.event_id JOIN members m ON m.id = s.member_id
            WHERE s.guest = 1 AND s.came = 1 AND e.held = 1 GROUP BY m.id ORDER BY m.name`,
      total: 2,
      lines: [
        ["Amy", 1],
        ["Gus", 1],
      ],
    },
    {
      question: "周几来的人最多？",
      sql: `SELECT e.weekday, count(*) AS n FROM signups s JOIN events e ON e.id = s.event_id
            WHERE s.came = 1 AND e.held = 1 GROUP BY e.weekday ORDER BY n DESC`,
      total: 2,
      lines: [
        [6, 16],
        [3, 7],
      ],
    },
    {
      question: "哪个球馆平均每场人最多？",
      sql: `SELECT e.venue, round(1.0 * count(s.event_id) / count(DISTINCT e.id), 1) AS n FROM events e
            LEFT JOIN signups s ON s.event_id = e.id AND s.came = 1 WHERE e.held = 1 GROUP BY e.venue ORDER BY n DESC`,
      total: 2,
      lines: [
        ["North Gym", 3.2],
        ["South Courts", 2.3],
      ],
    },
    {
      question: "12月一共办了几场活动？",
      sql: "SELECT date, venue FROM events WHERE held = 1 AND date BETWEEN '2026-12-01' AND '2026-12-31' ORDER BY date",
      total: 4,
    },
    {
      question: "哪一场来的人最多？",
      sql: `SELECT e.date, e.venue, count(*) AS n FROM signups s JOIN events e ON e.id = s.event_id
            WHERE s.came = 1 AND e.held = 1 GROUP BY e.id ORDER BY n DESC, e.date LIMIT 1`,
      total: 1,
      lines: [["2026-12-12", "North Gym", 4]],
    },
    {
      question: "下一场有几个人报名了？",
      sql: "SELECT m.name FROM signups s JOIN events e ON e.id = s.event_id JOIN members m ON m.id = s.member_id WHERE e.held = 0 AND s.came = 1 ORDER BY m.name",
      total: 3,
      lines: [["Amy"], ["Fay"], ["Hal"]],
    },
    {
      question: "11月入群的人里，谁来过三次以上？",
      sql: `SELECT m.name, ${played()} AS n FROM members m WHERE m.joined_on BETWEEN '2026-11-01' AND '2026-11-30' AND n >= 3`,
      total: 1,
      lines: [["Gus", 3]],
    },
    {
      question: "只打周三场、从来不打周六场的有谁？",
      sql: `SELECT m.name FROM members m WHERE ${played(" AND e.weekday = 3")} > 0 AND ${played(" AND e.weekday = 6")} = 0`,
      total: 1,
      lines: [["Dan"]],
    },
    {
      question: "Amy 和 Ben 一起打过几场？",
      sql: `SELECT e.date, e.venue FROM events e WHERE e.held = 1
            AND EXISTS (SELECT 1 FROM signups s JOIN members m ON m.id = s.member_id WHERE s.event_id = e.id AND s.guest = 0 AND s.came = 1 AND m.name LIKE '%Amy%')
            AND EXISTS (SELECT 1 FROM signups s JOIN members m ON m.id = s.member_id WHERE s.event_id = e.id AND s.guest = 0 AND s.came = 1 AND m.name LIKE '%Ben%')
            ORDER BY e.date`,
      total: 5,
    },
    {
      question: "每个月各有多少人次到场？",
      sql: `SELECT substr(e.date, 1, 7) AS month, count(*) AS n FROM signups s JOIN events e ON e.id = s.event_id
            WHERE s.came = 1 AND e.held = 1 GROUP BY month ORDER BY month`,
      total: 3,
      lines: [
        ["2026-10", 5],
        ["2026-11", 6],
        ["2026-12", 12],
      ],
    },
    {
      question: "入群后第一次来打球隔了最久的是谁？",
      sql: `SELECT m.name, CAST(julianday(min(e.date)) - julianday(m.joined_on) AS INTEGER) AS days FROM members m
            JOIN signups s ON s.member_id = m.id JOIN events e ON e.id = s.event_id WHERE ${CAME}
            GROUP BY m.id ORDER BY days DESC, m.name LIMIT 1`,
      total: 1,
      lines: [["Amy", 215]],
    },
    {
      question: "晚上场和上午场，哪种来的人多？",
      sql: `SELECT CASE WHEN e.start_time >= '17:00' THEN 'evening' ELSE 'morning' END AS part, count(*) AS n
            FROM signups s JOIN events e ON e.id = s.event_id WHERE s.came = 1 AND e.held = 1 GROUP BY part ORDER BY n DESC`,
      total: 2,
      lines: [
        ["morning", 16],
        ["evening", 7],
      ],
    },
  ],
};
