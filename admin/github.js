/**
 * Femboy Hangout Studio — GitHub REST & Git Data API Client
 * Supports atomic multi-file commits (JSON + uploaded images) and optional Pull Requests.
 */
(function (global) {
  'use strict';

  const API_BASE = 'https://api.github.com';

  function parseRepo(repoString) {
    const clean = String(repoString || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/^\/|\/$/g, '');
    const parts = clean.split('/');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new Error('Repository must be in "owner/repo" format (e.g. Femboy-Hangout/Femboy-Hangout-Website).');
    }
    return { owner: parts[0], repo: parts[1] };
  }

  async function ghRequest(path, { token, method = 'GET', body } = {}) {
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (token) headers.Authorization = `Bearer ${token.trim()}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { message: text };
    }

    if (!res.ok) {
      let msg = (data && data.message) || `GitHub API error (${res.status})`;
      if (res.status === 401) {
        msg = 'Invalid or expired GitHub token. Please generate a new Personal Access Token.';
      } else if (res.status === 403) {
        msg = `Permission denied: ${msg}. Make sure your token has "Contents: Read and write" access to this repository.`;
      } else if (res.status === 404) {
        msg = `Not found (${path}). Check the repository name, branch, and that your token has access to this repo.`;
      } else if (res.status === 422 && /fast forward|reference/i.test(msg)) {
        msg = 'The repository was updated by someone else. Use "Pull Latest from GitHub" first, then publish again.';
      }
      const err = new Error(msg);
      err.status = res.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  function encodeBranch(branch) {
    return String(branch || 'main')
      .trim()
      .split('/')
      .map(encodeURIComponent)
      .join('/');
  }

  async function verifyConnection({ repoString, branch, token }) {
    if (!token || !token.trim()) {
      throw new Error('Please paste a GitHub Personal Access Token.');
    }
    const { owner, repo } = parseRepo(repoString);
    const cleanBranch = String(branch || 'main').trim();

    const [user, repoInfo, refInfo] = await Promise.all([
      ghRequest('/user', { token }),
      ghRequest(`/repos/${owner}/${repo}`, { token }),
      ghRequest(`/repos/${owner}/${repo}/git/ref/heads/${encodeBranch(cleanBranch)}`, { token })
    ]);

    return {
      owner,
      repo,
      branch: cleanBranch,
      user: {
        login: user.login,
        avatar_url: user.avatar_url,
        name: user.name || user.login
      },
      canPush: repoInfo.permissions ? Boolean(repoInfo.permissions.push) : true,
      headSha: refInfo.object.sha
    };
  }

  function decodeBase64Utf8(b64) {
    const clean = String(b64 || '').replace(/\n/g, '');
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  async function fetchJsonFile({ repoString, branch, path, token }) {
    const { owner, repo } = parseRepo(repoString);
    const cleanBranch = String(branch || 'main').trim();
    const data = await ghRequest(
      `/repos/${owner}/${repo}/contents/${path}?ref=${encodeURIComponent(cleanBranch)}`,
      { token }
    );
    const text = decodeBase64Utf8(data.content);
    return JSON.parse(text);
  }

  /**
   * Publish multiple files (UTF-8 text or base64 binary) in ONE clean atomic commit.
   * files: Array<{ path: string, content: string, encoding: 'utf-8' | 'base64' }>
   */
  async function publishAtomicCommit({
    repoString,
    branch,
    token,
    message,
    files,
    createPR = false,
    prTitle = ''
  }) {
    const { owner, repo } = parseRepo(repoString);
    const baseBranch = String(branch || 'main').trim();
    const commitMsg = String(message || 'Update website content via Studio').trim();

    if (!Array.isArray(files) || files.length === 0) {
      throw new Error('There are no changed files to publish.');
    }

    // 1. Get latest commit on base branch
    const refData = await ghRequest(
      `/repos/${owner}/${repo}/git/ref/heads/${encodeBranch(baseBranch)}`,
      { token }
    );
    const baseCommitSha = refData.object.sha;

    // 2. Get base tree SHA
    const commitData = await ghRequest(
      `/repos/${owner}/${repo}/git/commits/${baseCommitSha}`,
      { token }
    );
    const baseTreeSha = commitData.tree.sha;

    // 3. Create blobs for every changed / uploaded file
    const treeEntries = [];
    for (const file of files) {
      const blob = await ghRequest(`/repos/${owner}/${repo}/git/blobs`, {
        token,
        method: 'POST',
        body: {
          content: file.content,
          encoding: file.encoding || 'utf-8'
        }
      });
      treeEntries.push({
        path: file.path.replace(/^\/+/, ''),
        mode: '100644',
        type: 'blob',
        sha: blob.sha
      });
    }

    // 4. Create new tree on top of base tree
    const newTree = await ghRequest(`/repos/${owner}/${repo}/git/trees`, {
      token,
      method: 'POST',
      body: {
        base_tree: baseTreeSha,
        tree: treeEntries
      }
    });

    // 5. Create commit
    const newCommit = await ghRequest(`/repos/${owner}/${repo}/git/commits`, {
      token,
      method: 'POST',
      body: {
        message: commitMsg,
        tree: newTree.sha,
        parents: [baseCommitSha]
      }
    });

    // 6. Either fast-forward base branch OR create a PR branch + Pull Request
    if (!createPR) {
      await ghRequest(`/repos/${owner}/${repo}/git/refs/heads/${encodeBranch(baseBranch)}`, {
        token,
        method: 'PATCH',
        body: {
          sha: newCommit.sha,
          force: false
        }
      });
      return {
        mode: 'direct',
        sha: newCommit.sha,
        url: `https://github.com/${owner}/${repo}/commit/${newCommit.sha}`,
        branch: baseBranch
      };
    } else {
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
      const prBranch = `studio/update-${stamp}`;
      await ghRequest(`/repos/${owner}/${repo}/git/refs`, {
        token,
        method: 'POST',
        body: {
          ref: `refs/heads/${prBranch}`,
          sha: newCommit.sha
        }
      });
      const pr = await ghRequest(`/repos/${owner}/${repo}/pulls`, {
        token,
        method: 'POST',
        body: {
          title: prTitle || commitMsg,
          head: prBranch,
          base: baseBranch,
          body: `Updated via **Femboy Hangout Studio**.\n\nFiles updated:\n${files.map((f) => `- \`${f.path}\``).join('\n')}`
        }
      });
      return {
        mode: 'pr',
        sha: newCommit.sha,
        url: pr.html_url,
        prNumber: pr.number,
        branch: prBranch
      };
    }
  }

  global.FHGithub = {
    parseRepo,
    verifyConnection,
    fetchJsonFile,
    publishAtomicCommit
  };
})(window);
