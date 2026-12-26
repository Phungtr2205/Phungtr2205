// Reads public profile data from the GitHub GraphQL API into profile/data/github.json.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const config = JSON.parse(await readFile(new URL('config.json', import.meta.url), 'utf8'));
const token = process.env.GITHUB_TOKEN;
const login = config.username;

if (!token) {
  console.log('No GITHUB_TOKEN set, so nothing was fetched. Cards will use sample data.');
  process.exit(0);
}
if (!login || login === 'your-username') {
  console.log('Set "username" in profile/config.json first. Nothing was fetched.');
  process.exit(0);
}

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`GitHub API returned ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(json.errors.map((e) => e.message).join('; '));
  return json.data;
}

const { user } = await gql(`query($login:String!){ user(login:$login){
  followers{totalCount} pullRequests{totalCount} issues{totalCount}
  contributionsCollection{
    contributionYears
    contributionCalendar{ totalContributions weeks{ contributionDays{ date weekday contributionCount contributionLevel } } }
  }
}}`, { login });

let commits = 0;
for (const year of user.contributionsCollection.contributionYears) {
  const data = await gql(`query($login:String!,$from:DateTime!,$to:DateTime!){ user(login:$login){
    contributionsCollection(from:$from,to:$to){ totalCommitContributions } }}`,
    { login, from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` });
  commits += data.user.contributionsCollection.totalCommitContributions;
}

const repos = [];
let cursor = null;
do {
  const data = await gql(`query($login:String!,$cursor:String){ user(login:$login){
    repositories(first:100, after:$cursor, ownerAffiliations:OWNER, privacy:PUBLIC, isFork:false){
      totalCount pageInfo{hasNextPage endCursor}
      nodes{ name stargazerCount languages(first:20){ edges{ size node{ name color } } } }
    }}}`, { login, cursor });
  const page = data.user.repositories;
  repos.push(...page.nodes);
  cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
} while (cursor);

const languages = {};
for (const repo of repos) {
  for (const { size, node } of repo.languages.edges) {
    languages[node.name] ??= { name: node.name, color: node.color, size: 0 };
    languages[node.name].size += size;
  }
}

const calendar = user.contributionsCollection.contributionCalendar;
const out = {
  commits,
  pullRequests: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: repos.reduce((n, r) => n + r.stargazerCount, 0),
  repos: repos.length,
  followers: user.followers.totalCount,
  languages: Object.values(languages).sort((a, b) => b.size - a.size),
  total: calendar.totalContributions,
  weeks: calendar.weeks.map((w) => w.contributionDays),
};

const dir = new URL('data/', import.meta.url);
await mkdir(dir, { recursive: true });
await writeFile(new URL('github.json', dir), JSON.stringify(out, null, 2));
console.log(`Saved data for ${login}: ${out.total} contributions, ${out.repos} repos.`);
