
// Fetch public GitHub profile and repository data into profile/data/github.json.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const config = JSON.parse(
  await readFile(new URL('config.json', import.meta.url), 'utf8'),
);

const token = process.env.GITHUB_TOKEN;
const login = config.username;

if (!token) {
  throw new Error('Missing GITHUB_TOKEN. Cannot fetch GitHub data.');
}

if (!login || login === 'your-username') {
  throw new Error('Set a valid "username" in profile/config.json.');
}

async function gql(query, variables = {}) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'profile-cards',
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    throw new Error(
      `GitHub API returned ${res.status}: ${await res.text()}`,
    );
  }

  const json = await res.json();

  if (json.errors) {
    throw new Error(
      json.errors.map((error) => error.message).join('; '),
    );
  }

  return json.data;
}

// 1. Fetch public profile and contribution data.
const profileData = await gql(
  `query($login: String!) {
    user(login: $login) {
      id
      login
      name
      bio
      avatarUrl
      url
      location
      company
      websiteUrl
      twitterUsername
      createdAt

      followers {
        totalCount
      }

      following {
        totalCount
      }

      pullRequests {
        totalCount
      }

      issues {
        totalCount
      }

      contributionsCollection {
        contributionYears
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              weekday
              contributionCount
              contributionLevel
            }
          }
        }
      }
    }
  }`,
  { login },
);

const user = profileData.user;

if (!user) {
  throw new Error(`GitHub user "${login}" was not found.`);
}

// 2. Fetch commit contributions from every available year.
let commits = 0;

for (const year of user.contributionsCollection.contributionYears) {
  const result = await gql(
    `query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          totalCommitContributions
        }
      }
    }`,
    {
      login,
      from: `${year}-01-01T00:00:00Z`,
      to: `${year}-12-31T23:59:59Z`,
    },
  );

  commits +=
    result.user.contributionsCollection.totalCommitContributions;
}

// 3. Fetch ALL public repositories owned by the user.
// Includes forks. Pagination handles accounts with over 100 repositories.
const repos = [];
let cursor = null;

do {
  const result = await gql(
    `query($login: String!, $cursor: String, $authorId: ID!) {
      user(login: $login) {
        repositories(
          first: 100
          after: $cursor
          ownerAffiliations: OWNER
          privacy: PUBLIC
          orderBy: { field: UPDATED_AT, direction: DESC }
        ) {
          totalCount
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            name
            description
            url
            homepageUrl
            isFork
            forkCount
            stargazerCount
            createdAt
            updatedAt

            primaryLanguage {
              name
              color
            }

            languages(first: 20) {
              edges {
                size
                node {
                  name
                  color
                }
              }
            }

            defaultBranchRef {
              target {
                ... on Commit {
                  history(first: 20, author: { id: $authorId }) {
                    nodes {
                      oid
                      messageHeadline
                      committedDate
                      parents {
                        totalCount
                      }
                    }
                  }
                }
              }
            }

            repositoryTopics(first: 10) {
              nodes {
                topic {
                  name
                }
              }
            }
          }
        }
      }
    }`,
    { login, cursor, authorId: user.id },
  );

  const page = result.user.repositories;

  repos.push(...page.nodes);

  cursor = page.pageInfo.hasNextPage
    ? page.pageInfo.endCursor
    : null;
} while (cursor);

// 4. Aggregate programming languages, leaving out the profile repo (these card scripts).
const languages = {};

for (const repo of repos) {
  if (repo.name.toLowerCase() === login.toLowerCase()) continue;

  for (const { size, node } of repo.languages.edges) {
    if (!languages[node.name]) {
      languages[node.name] = {
        name: node.name,
        color: node.color,
        size: 0,
      };
    }

    languages[node.name].size += size;
  }
}

const sortedLanguages = Object.values(languages).sort(
  (a, b) => b.size - a.size,
);

// 5. Latest commits by the user, without the profile repo, merges and messages with no words.
const recentCommits = repos
  .filter((repo) => repo.name.toLowerCase() !== login.toLowerCase())
  .flatMap((repo) =>
    (repo.defaultBranchRef?.target.history.nodes ?? [])
      .filter((c) => c.parents.totalCount < 2 && /\p{L}/u.test(c.messageHeadline))
      .map((c) => ({
        repo: repo.name,
        oid: c.oid,
        message: c.messageHeadline,
        date: c.committedDate,
      })),
  )
  .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  .slice(0, 4);

// 6. Build final data.
const calendar =
  user.contributionsCollection.contributionCalendar;

const out = {
  profile: {
    username: user.login,
    name: user.name,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    url: user.url,
    location: user.location,
    company: user.company,
    websiteUrl: user.websiteUrl,
    twitterUsername: user.twitterUsername,
    createdAt: user.createdAt,
    followers: user.followers.totalCount,
    following: user.following.totalCount,
  },

  // render.mjs reads these keys at the top level.
  commits,
  pullRequests: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: repos.reduce(
    (total, repo) => total + repo.stargazerCount,
    0,
  ),
  repos: repos.length,
  followers: user.followers.totalCount,

  languages: sortedLanguages,
  recentCommits,

  total: calendar.totalContributions,
  weeks: calendar.weeks.map((week) => week.contributionDays),

  repositories: repos.map((repo) => ({
    name: repo.name,
    description: repo.description,
    url: repo.url,
    homepageUrl: repo.homepageUrl,
    isFork: repo.isFork,
    forkCount: repo.forkCount,
    stars: repo.stargazerCount,
    createdAt: repo.createdAt,
    updatedAt: repo.updatedAt,
    primaryLanguage: repo.primaryLanguage,
    languages: repo.languages.edges.map(({ size, node }) => ({
      name: node.name,
      color: node.color,
      size,
    })),
    topics: repo.repositoryTopics.nodes.map(
      ({ topic }) => topic.name,
    ),
  })),
};

// 7. Save JSON.
const dir = new URL('data/', import.meta.url);

await mkdir(dir, { recursive: true });

await writeFile(
  new URL('github.json', dir),
  JSON.stringify(out, null, 2),
);

console.log(`Successfully fetched GitHub data for ${login}.`);
console.log(`Repositories: ${repos.length}`);
console.log(`Stars: ${out.stars}`);
console.log(`Contributions: ${out.total}`);
console.log(`Languages: ${sortedLanguages.length}`);
