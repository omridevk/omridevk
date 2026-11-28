import {readFile, writeFile} from 'node:fs/promises'

const user = process.env.GITHUB_USER ?? 'omridevk'
const token = process.env.GITHUB_TOKEN
const output = process.argv[2] ?? 'corridor/corridor.svg'
const graphFile = process.argv[3] ?? 'profile-3d-contrib/profile-night-green.svg'
const skillsFile = process.argv[4] ?? 'skills.svg'
const skillOrder = ['conciv', 'TypeScript', 'JavaScript', 'HTML', 'CSS', 'Solid', 'React', 'Angular', 'Next.js', 'Tailwind', 'Vite', 'webpack', 'Node.js', 'Bun', 'Deno', 'Rust', 'Haskell', 'Java', 'PHP', 'Swift', 'Vitest', 'Jest', 'GraphQL', 'Electron', 'PostgreSQL', 'SQLite', 'Redis', 'Docker', 'AWS', 'Cloudflare', 'Workers', 'GitHub Actions', 'npm', 'pnpm', 'Git', 'Linux', 'WebStorm', 'Figma']
const enemySkills = ['webpack', 'Java', 'PHP', 'Angular', 'Docker', 'Rust', 'React', 'TypeScript']

const width = 840
const height = 558
const barHeight = 80
const viewHeight = height - barHeight
const horizon = viewHeight / 2
const columns = 60
const columnWidth = width / columns
const framesPerSecond = 15
const fieldOfView = (66 * Math.PI) / 180
const walkSpeed = 2
const cornerRadius = 0.5
const cornerSpeed = 1.1
const leadDistance = 1.2
const leadShare = 0.35
const endSeconds = 3.6
const graphSeconds = 4
const growFrom = 0.4
const growTo = 3
const diveSeconds = 1.6
const introSeconds = graphSeconds + diveSeconds
const fadeSeconds = 0.5
const longSegment = 8
const shortSegment = 3
const segmentPattern = ['E', 'S', 'W', 'S', 'E', 'S', 'W']
const monsterCells = [3, 7]
const killDistance = 2.4
const spotDistance = 6.5

const wallColors = [
  [68, 68, 68],
  [27, 125, 40],
  [36, 167, 54],
  [45, 209, 67],
  [87, 218, 105],
]
const levelIndex = {NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4}
const directions = {E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1]}

async function fetchCalendar() {
  const query = `query($login: String!) { user(login: $login) { avatarUrl(size: 24) contributionsCollection { contributionCalendar {
    totalContributions weeks { contributionDays { date contributionCount contributionLevel } } } } } }`
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'contribution-run'},
    body: JSON.stringify({query, variables: {login: user}}),
  })
  if (!response.ok) throw new Error(`GitHub answered ${response.status}: ${await response.text()}`)
  const body = await response.json()
  if (body.errors) throw new Error(JSON.stringify(body.errors))
  return {avatarUrl: body.data.user.avatarUrl, ...body.data.user.contributionsCollection.contributionCalendar}
}

async function fetchAvatar(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`avatar answered ${response.status}`)
  const type = response.headers.get('content-type') ?? 'image/png'
  return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`
}

function round(value, digits = 3) {
  const scale = 10 ** digits
  return Math.round(value * scale) / scale
}

function short(value) {
  return String(value).replace(/^(-?)0\./, '$1.')
}

function hex(channels) {
  return `#${channels.map((channel) => Math.max(0, Math.min(15, Math.round(channel / 17))).toString(16)).join('')}`
}

function weekTotal(week) {
  return week.contributionDays.reduce((sum, day) => sum + day.contributionCount, 0)
}

function keyframes(name, entries) {
  return `@keyframes ${name}{${entries.join('')}}`
}

async function readSkills(file) {
  const source = await readFile(file, 'utf8')
  const tiles = source.split('<g transform="translate(').slice(1).map((tile) => {
    const start = tile.indexOf('<svg')
    return tile.slice(start, tile.lastIndexOf('</svg>') + 6).replace(/<svg [^>]*?viewBox="0 0 256 256"[^>]*>/, '<svg x="-40" y="-92" width="80" height="80" viewBox="0 0 256 256">')
  })
  return enemySkills.map((name) => ({name, icon: tiles[skillOrder.indexOf(name)]}))
}

async function readGraph(file) {
  const source = await readFile(file, 'utf8')
  const style = source.slice(source.indexOf('<style>') + 7, source.indexOf('</style>'))
  const scopedStyle = style
    .replace(/\*\s*\{[^}]*\}/, '')
    .replace(/\.([a-z][a-z0-9-]*)/g, '.t3-$1')
  const body = source
    .slice(source.indexOf('</style>') + 8, source.lastIndexOf('</svg>'))
    .replace(
      /<g transform="translate\(([\d.]+) ([\d.]+)\)"><animateTransform [^>]*values="[\d.]+ ([\d.]+);[^"]*"[^>]*><\/animateTransform>/g,
      (_, x, y, fromY) => `<g transform="translate(${x} ${y})" class="grow" style="--d:${round(Number(fromY) - Number(y), 2)}px">`,
    )
    .replace(
      /<rect ([^>]*)><animate attributeName="height" values="([\d.]+);([\d.]+)"[^>]*><\/animate><\/rect>/g,
      (_, attributes, fromHeight, toHeight) => `<rect ${attributes} style="--h:${fromHeight}px;--H:${toHeight}px"></rect>`,
    )
    .replace(/<animate(Transform)?\b[^>]*>(<\/animate(Transform)?>)?/g, '')
    .replace(/ stroke="none"/g, '')
    .replace(/ x="0" y="0"/g, '')
    .replace(/class="([^"]+)"/g, (_, names) => `class="${names.split(/\s+/).map((name) => `t3-${name}`).join(' ')}"`)
  const cells = [...body.matchAll(/<g transform="translate\(([\d.]+) ([\d.]+)\)"><rect /g)].map((match) => [Number(match[1]), Number(match[2])])
  const focus = cells.length > 0 ? cells[Math.floor(cells.length / 2)] : [640, 425]
  return {style: scopedStyle, body, focus}
}

function buildPath() {
  const cells = [[2, 2]]
  const segments = []
  segmentPattern.forEach((heading) => {
    const length = heading === 'S' ? shortSegment : longSegment
    const [dx, dy] = directions[heading]
    const start = cells.length - 1
    for (let step = 0; step < length; step += 1) {
      const [x, y] = cells.at(-1)
      cells.push([x + dx, y + dy])
    }
    segments.push({heading, start, end: cells.length - 1})
  })
  return {cells, segments}
}

function buildWorld(path, weeks) {
  const mapWidth = Math.max(...path.cells.map(([x]) => x)) + 3
  const mapHeight = Math.max(...path.cells.map(([, y]) => y)) + 3
  const open = new Set(path.cells.map(([x, y]) => `${x},${y}`))
  const nearestStep = (x, y) =>
    path.cells.reduce(
      (best, [cx, cy], step) => {
        const distance = Math.abs(cx - x) + Math.abs(cy - y)
        return distance < best.distance ? {distance, step} : best
      },
      {distance: Number.POSITIVE_INFINITY, step: 0},
    ).step
  const wallLevel = (x, y) => {
    const week = weeks[Math.min(weeks.length - 1, Math.floor((nearestStep(x, y) / path.cells.length) * weeks.length))]
    return levelIndex[week.contributionDays[(x * 7 + y * 3) % week.contributionDays.length].contributionLevel]
  }
  const grid = Array.from({length: mapHeight}, (_, y) =>
    Array.from({length: mapWidth}, (_, x) => (open.has(`${x},${y}`) ? null : wallLevel(x, y))),
  )
  return {grid}
}

function headingAngle(heading) {
  return {E: 0, S: Math.PI / 2, W: Math.PI, N: -Math.PI / 2}[heading]
}

function buildTimeline(path) {
  const poses = []
  const pushFor = (seconds, poseAt) => {
    const frames = Math.round(seconds * framesPerSecond)
    for (let frame = 0; frame < frames; frame += 1) poses.push(poseAt(frame / frames))
  }
  path.segments.forEach((segment, index) => {
    const angle = headingAngle(segment.heading)
    const [sx, sy] = path.cells[segment.start]
    const [ex, ey] = path.cells[segment.end]
    const previous = path.segments[index - 1]
    const next = path.segments[index + 1]
    const [hx, hy] = directions[segment.heading]
    const [nx, ny] = next ? directions[next.heading] : [0, 0]
    const fromX = sx + 0.5 + (previous ? hx * cornerRadius : 0)
    const fromY = sy + 0.5 + (previous ? hy * cornerRadius : 0)
    const toX = ex + 0.5 - (next ? hx * cornerRadius : 0)
    const toY = ey + 0.5 - (next ? hy * cornerRadius : 0)
    const distance = Math.hypot(toX - fromX, toY - fromY)
    const delta = next ? Math.atan2(Math.sin(headingAngle(next.heading) - angle), Math.cos(headingAngle(next.heading) - angle)) : 0
    const leadStart = next ? Math.max(0, 1 - leadDistance / distance) : 1
    pushFor(distance / walkSpeed, (t) => {
      const lead = t > leadStart ? (t - leadStart) / (1 - leadStart) : 0
      return {x: fromX + (toX - fromX) * t, y: fromY + (toY - fromY) * t, angle: angle + delta * leadShare * lead * lead, turn: lead > 0 ? Math.sign(delta) : 0}
    })
    if (next) {
      const [cx, cy] = [ex + 0.5, ey + 0.5]
      const [endX, endY] = [cx + nx * cornerRadius, cy + ny * cornerRadius]
      pushFor(((Math.PI / 2) * cornerRadius) / cornerSpeed, (t) => ({
        x: (1 - t) * (1 - t) * toX + 2 * (1 - t) * t * cx + t * t * endX,
        y: (1 - t) * (1 - t) * toY + 2 * (1 - t) * t * cy + t * t * endY,
        angle: angle + delta * (leadShare + (1 - leadShare) * t),
        turn: Math.sign(delta),
      }))
    }
  })
  return poses
}

function castColumn(grid, pose, column) {
  const cameraX = ((column + 0.5) / columns) * 2 - 1
  const planeLength = Math.tan(fieldOfView / 2)
  const directionX = Math.cos(pose.angle)
  const directionY = Math.sin(pose.angle)
  const rayX = directionX - directionY * planeLength * cameraX
  const rayY = directionY + directionX * planeLength * cameraX
  let mapX = Math.floor(pose.x)
  let mapY = Math.floor(pose.y)
  const deltaX = Math.abs(1 / rayX)
  const deltaY = Math.abs(1 / rayY)
  const stepX = rayX < 0 ? -1 : 1
  const stepY = rayY < 0 ? -1 : 1
  let sideX = rayX < 0 ? (pose.x - mapX) * deltaX : (mapX + 1 - pose.x) * deltaX
  let sideY = rayY < 0 ? (pose.y - mapY) * deltaY : (mapY + 1 - pose.y) * deltaY
  let side = 0
  for (let guard = 0; guard < 64; guard += 1) {
    if (sideX < sideY) {
      sideX += deltaX
      mapX += stepX
      side = 0
    } else {
      sideY += deltaY
      mapY += stepY
      side = 1
    }
    const level = grid[mapY]?.[mapX]
    if (level !== null && level !== undefined) {
      return {distance: Math.max(side === 0 ? sideX - deltaX : sideY - deltaY, 0.05), level, side}
    }
  }
  return {distance: 64, level: 0, side: 0}
}

function screenPosition(pose, x, y) {
  const directionX = Math.cos(pose.angle)
  const directionY = Math.sin(pose.angle)
  const relativeX = x - pose.x
  const relativeY = y - pose.y
  const depth = relativeX * directionX + relativeY * directionY
  const lateral = -relativeX * directionY + relativeY * directionX
  if (depth <= 0.2) return null
  return {depth, screenX: (lateral / (depth * Math.tan(fieldOfView / 2)) + 1) * 0.5 * width, angle: Math.atan2(lateral, depth)}
}

const monsterLegs = `<g class="legs"><rect x="-36" y="-12" width="16" height="12" fill="#13581c"/><rect x="20" y="-12" width="16" height="12" fill="#13581c"/></g><g class="legs legs-alt"><rect x="-30" y="-12" width="16" height="12" fill="#13581c"/><rect x="14" y="-12" width="16" height="12" fill="#13581c"/></g>`
const blastSprite = `<rect x="-54" y="-70" width="108" height="36" fill="#f0883e"/><rect x="-36" y="-96" width="72" height="88" fill="#f0883e"/><rect x="-36" y="-70" width="72" height="36" fill="#ffd33d"/><rect x="-18" y="-84" width="36" height="64" fill="#ffd33d"/><rect x="-14" y="-62" width="28" height="20" fill="#fff8c5"/><rect x="-62" y="-104" width="14" height="14" fill="#57da69"/><rect x="50" y="-30" width="12" height="12" fill="#57da69"/><rect x="40" y="-110" width="10" height="10" fill="#24a736"/><rect x="-50" y="-20" width="10" height="10" fill="#24a736"/>`

function blaster(bottom) {
  const top = bottom - 118
  const pixels = [
    [-60, 70, 120, 48, '#30363d'],
    [-48, 40, 96, 34, '#484f58'],
    [-34, 14, 68, 30, '#6e7681'],
    [-22, 0, 44, 18, '#8b949e'],
    [-14, -6, 28, 10, '#b1bac4'],
    [-40, 52, 80, 8, '#D7263D'],
    [-12, 22, 24, 18, '#57da69'],
    [-6, 26, 12, 10, '#d2ffd9'],
    [-60, 96, 30, 22, '#21262d'],
    [30, 96, 30, 22, '#21262d'],
    [-70, 84, 14, 34, '#161b22'],
    [56, 84, 14, 34, '#161b22'],
  ]
  return pixels.map(([x, y, w, h, fill]) => `<rect x="${width / 2 + x}" y="${top + y}" width="${w}" height="${h}" fill="${fill}"/>`).join('')
}

function muzzleFlash(bottom) {
  const tip = bottom - 124
  return `<rect x="${width / 2 - 26}" y="${tip - 34}" width="52" height="40" fill="#f0883e"/><rect x="${width / 2 - 40}" y="${tip - 20}" width="80" height="14" fill="#ffd33d"/><rect x="${width / 2 - 14}" y="${tip - 46}" width="28" height="56" fill="#ffd33d"/><rect x="${width / 2 - 8}" y="${tip - 26}" width="16" height="20" fill="#fff8c5"/>`
}

function render(calendar, avatar, graph, skills) {
  const weeks = calendar.weeks
  const path = buildPath()
  const {grid} = buildWorld(path, weeks)
  const poses = buildTimeline(path)
  const runEnd = introSeconds + poses.length / framesPerSecond
  const duration = round(runEnd + endSeconds + fadeSeconds, 2)
  const at = (seconds) => short(round((seconds / duration) * 100, 2))
  const frameTime = (frame) => at(introSeconds + frame / framesPerSecond)

  const monsterSpots = path.segments
    .filter((segment) => segment.heading !== 'S')
    .flatMap((segment) => monsterCells.map((offset) => path.cells[segment.start + offset]))
  const monsters = monsterSpots.map(([x, y], index) => {
    const first = Math.floor((index * weeks.length) / monsterSpots.length)
    const last = Math.floor(((index + 1) * weeks.length) / monsterSpots.length)
    return {x: x + 0.5, y: y + 0.5, value: weeks.slice(first, last).reduce((sum, week) => sum + weekTotal(week), 0)}
  })

  const columnFrames = Array.from({length: columns}, () => [])
  const depthBuffers = poses.map((pose) =>
    Array.from({length: columns}, (_, column) => {
      const hit = castColumn(grid, pose, column)
      const light = Math.max(0.22, Math.min(1, 1.25 - hit.distance / 7)) * (hit.side === 1 ? 0.72 : 1)
      columnFrames[column].push({scale: short(round(Math.min(2.2, 1 / hit.distance), 2)), fill: hex(wallColors[hit.level].map((channel) => channel * light))})
      return hit.distance
    }),
  )

  const tracks = monsters.map((monster) => {
    const states = poses.map((pose, frame) => {
      const view = screenPosition(pose, monster.x, monster.y)
      if (!view) return null
      const column = Math.floor(view.screenX / columnWidth)
      if (column < 0 || column >= columns || depthBuffers[frame][column] < view.depth - 0.3) return null
      return view
    })
    const killFrame = states.findIndex((state) => state && state.depth < killDistance && Math.abs(state.angle) < 0.2)
    const spotFrame = states.findIndex((state) => state && state.depth < spotDistance)
    return {monster, states, killFrame, spotFrame}
  })
  const kills = tracks.filter((track) => track.killFrame >= 0).sort((a, b) => a.killFrame - b.killFrame)

  const styles = []
  const columnElements = columnFrames.map((frames, column) => {
    const entries = [`0%{scale:1 ${frames[0].scale};fill:${frames[0].fill}}`]
    frames.forEach((frame, index) => {
      const previous = frames[index - 1]
      if (previous && previous.scale === frame.scale && previous.fill === frame.fill) return
      entries.push(`${frameTime(index)}%{scale:1 ${frame.scale};fill:${frame.fill}}`)
    })
    styles.push(keyframes(`c${column}`, entries), `.c${column}{animation-name:c${column}}`)
    const x = round(column * columnWidth, 2)
    return `<g class="col c${column}"><rect x="${x}" width="${round(columnWidth + 0.6, 2)}" height="${viewHeight}"/><rect x="${x}" width="${round(columnWidth + 0.6, 2)}" height="${viewHeight}" fill="url(#mortar)"/></g>`
  })

  const spriteElements = tracks.map((track, index) => {
    const entries = ['0%{opacity:0}']
    const blastEntries = ['0%{opacity:0}']
    const hurtEntries = ['0%{opacity:0}']
    const place = (state, grow) => {
      const size = viewHeight / state.depth
      return `translate:${round(state.screenX, 1)}px ${round(horizon + size / 2, 1)}px;scale:${short(round(((size * 0.62) / 100) * grow, 3))}`
    }
    let wasVisible = false
    track.states.forEach((state, frame) => {
      const alive = track.killFrame < 0 || frame < track.killFrame
      const visible = Boolean(state) && alive
      if (visible) entries.push(`${frameTime(frame)}%{opacity:1;${place(state, 1)}}`)
      else if (wasVisible) entries.push(`${frameTime(frame)}%{opacity:0}`)
      wasVisible = visible
      const sinceKill = frame - track.killFrame
      if (track.killFrame >= 0 && sinceKill >= 0 && sinceKill < 6 && state) blastEntries.push(`${frameTime(frame)}%{opacity:1;${place(state, 1 + sinceKill * 0.2)}}`)
      if (track.killFrame >= 0 && sinceKill === 6) blastEntries.push(`${frameTime(frame)}%{opacity:0}`)
    })
    if (track.killFrame >= 2) hurtEntries.push(`${frameTime(track.killFrame - 2)}%{opacity:.75}`, `${frameTime(track.killFrame)}%{opacity:0}`)
    styles.push(
      keyframes(`m${index}`, entries),
      keyframes(`b${index}`, blastEntries),
      keyframes(`h${index}`, hurtEntries),
      `.m${index}{animation-name:m${index}}.b${index}{animation-name:b${index}}.h${index}{animation-name:h${index}}`,
    )
    return `<g class="frame m${index}"><g class="waddle">${skills[index % skills.length].icon}${monsterLegs}<rect class="frame h${index}" x="-46" y="-98" width="92" height="98" fill="#ff3b30"/></g></g><g class="frame b${index}">${blastSprite}</g>`
  })

  const fireEntries = ['0%{opacity:0}']
  const kickEntries = ['0%{translate:0 0}']
  const grinEntries = ['0%{opacity:0}']
  kills.forEach((track) => {
    fireEntries.push(`${frameTime(track.killFrame - 2)}%{opacity:1}`, `${frameTime(track.killFrame)}%{opacity:0}`)
    kickEntries.push(`${frameTime(track.killFrame - 2)}%{translate:0 14px}`, `${frameTime(track.killFrame + 1)}%{translate:0 0}`)
    grinEntries.push(`${frameTime(track.killFrame)}%{opacity:.45}`, `${frameTime(track.killFrame + 4)}%{opacity:0}`)
  })
  const hitEntries = ['0%{opacity:0}']
  tracks
    .filter((track) => track.spotFrame >= 0)
    .sort((a, b) => a.spotFrame - b.spotFrame)
    .forEach((track) => hitEntries.push(`${frameTime(track.spotFrame + 3)}%{opacity:.5}`, `${frameTime(track.spotFrame + 6)}%{opacity:0}`))
  styles.push(keyframes('fire', fireEntries), keyframes('kick', kickEntries), keyframes('grin', grinEntries), keyframes('hit', hitEntries))

  const walkEntries = poses.map((pose, frame) => {
    const offset = pose.turn === 0 ? round(Math.abs(Math.sin((frame / framesPerSecond) * Math.PI * walkSpeed)) * -7, 1) : 0
    return `${frameTime(frame)}%{translate:${round(offset * 0.5, 1)}px ${offset}px}`
  })
  styles.push(keyframes('walk', ['0%{translate:0 0}', ...walkEntries]))

  const lookFor = (frame) => {
    const pose = poses[frame]
    if (pose.turn !== 0) return pose.turn
    if (kills.some((track) => frame >= track.killFrame && frame < track.killFrame + 5)) return 2
    const slot = Math.floor(frame / Math.round(framesPerSecond * 1.3)) % 6
    return slot === 2 ? -1 : slot === 5 ? 1 : 0
  }
  const facePose = {
    '-1': 'translate:-4px 0;scale:.9 1',
    0: 'translate:0 0;scale:1 1',
    1: 'translate:61px 0;scale:-.9 1',
    2: 'translate:-4px -4px;scale:1.12 1.12',
  }
  const faceEntries = ['0%{translate:0 0;scale:1 1}']
  poses.forEach((_, frame) => {
    const look = lookFor(frame)
    if (frame === 0 || look !== lookFor(frame - 1)) faceEntries.push(`${frameTime(frame)}%{${facePose[look]}}`)
  })
  styles.push(keyframes('face', faceEntries))

  const scoreValues = kills.reduce((running, track) => running.concat([(running.at(-1) ?? 0) + track.monster.value]), [0])
  const scores = scoreValues.map((value, index) => {
    const from = index === 0 ? '0' : frameTime(kills[index - 1].killFrame)
    const to = index === kills.length ? null : frameTime(kills[index].killFrame)
    const entries = index === 0 ? ['0%{opacity:1}', `${to}%{opacity:0}`] : ['0%{opacity:0}', `${from}%{opacity:1}`, ...(to ? [`${to}%{opacity:0}`] : [])]
    styles.push(keyframes(`s${index}`, entries), `.s${index}{animation-name:s${index}}`)
    return `<text class="frame digits s${index}" x="128" y="${viewHeight + 50}" text-anchor="middle">${String(value).padStart(4, '0')}</text>`
  })

  const weekFrames = poses.map((pose) => {
    const step = path.cells.reduce(
      (best, [cx, cy], index) => {
        const distance = Math.hypot(cx + 0.5 - pose.x, cy + 0.5 - pose.y)
        return distance < best.distance ? {distance, index} : best
      },
      {distance: Number.POSITIVE_INFINITY, index: 0},
    ).index
    return Math.min(weeks.length - 1, Math.floor((step / (path.cells.length - 1)) * (weeks.length - 1)))
  })
  const weekLabels = weeks.map((_, index) => {
    const frames = weekFrames.flatMap((value, frame) => (value === index ? [frame] : []))
    if (frames.length === 0) return ''
    styles.push(keyframes(`w${index}`, ['0%{opacity:0}', `${frameTime(frames[0])}%{opacity:1}`, `${frameTime(frames.at(-1) + 1)}%{opacity:0}`]), `.w${index}{animation-name:w${index}}`)
    return `<text class="frame digits w${index}" x="330" y="${viewHeight + 50}" text-anchor="middle">${String(index + 1).padStart(2, '0')}</text>`
  })

  const graphX = (graph.focus[0] / 1280) * width
  const graphY = (graph.focus[1] / 850) * height
  const best = Math.max(...weeks.flatMap((week) => week.contributionDays.map((day) => day.contributionCount)))
  const year = weeks.at(-1).contributionDays[0].date.slice(0, 4)

  styles.push(
    graph.style,
    `.t3 text{font-family:Ubuntu,Helvetica,Arial,sans-serif}`,
    `.col,.frame{animation-duration:${duration}s;animation-iteration-count:infinite;animation-timing-function:step-end}`,
    `.col{transform-box:view-box;transform-origin:0 ${horizon}px}`,
    `.frame{opacity:0}`,
    keyframes('waddle', ['0%,100%{translate:0 0;rotate:0deg}', '50%{translate:0 -5px;rotate:-4deg}']),
    keyframes('step', ['0%,49%{opacity:1}', '50%,100%{opacity:0}']),
    `.waddle{animation:waddle .5s steps(2) infinite}.legs{animation:step .5s steps(1) infinite}.legs-alt{animation-delay:-.25s}`,
    `.fire{opacity:0;animation:fire ${duration}s step-end infinite}`,
    `.kick{animation:kick ${duration}s step-end infinite}`,
    `.grin{opacity:0;animation:grin ${duration}s step-end infinite}`,
    `.hit{opacity:0;animation:hit ${duration}s step-end infinite}`,
    `.walk{animation:walk ${duration}s step-end infinite}`,
    `.face{transform-box:view-box;animation:face ${duration}s step-end infinite}`,
    keyframes('t3grow', [`0%,${at(growFrom)}%{translate:0 var(--d)}`, `${at(growTo)}%,100%{translate:0 0}`]),
    keyframes('t3side', [`0%,${at(growFrom)}%{height:var(--h)}`, `${at(growTo)}%,100%{height:var(--H)}`]),
    `.t3 .t3-grow{animation:t3grow ${duration}s cubic-bezier(.2,.7,.3,1) infinite}`,
    `.t3 rect[style]{animation:t3side ${duration}s cubic-bezier(.2,.7,.3,1) infinite}`,
    keyframes('graph', ['0%{opacity:0;scale:1}', `${at(0.5)}%{opacity:1;scale:1}`, `${at(graphSeconds)}%{opacity:1;scale:1.04}`, `${at(introSeconds)}%{opacity:0;scale:7}`, '100%{opacity:0;scale:7}']),
    keyframes('reveal', [`0%,${at(introSeconds - 0.6)}%{opacity:0}`, `${at(introSeconds)}%,${at(duration - fadeSeconds)}%{opacity:1}`, '100%{opacity:0}']),
    keyframes('banner', [`0%,${at(graphSeconds - 0.3)}%{opacity:0}`, `${at(graphSeconds)}%,${at(introSeconds - 0.2)}%{opacity:1}`, `${at(introSeconds)}%,100%{opacity:0}`]),
    `.graph{transform-box:view-box;transform-origin:${round(graphX, 1)}px ${round(graphY, 1)}px;animation:graph ${duration}s ease-in infinite}`,
    `.reveal{opacity:0;animation:reveal ${duration}s linear infinite}`,
    keyframes('finale', [`0%,${at(runEnd - 0.2)}%{opacity:0}`, `${at(runEnd + 0.4)}%,${at(duration - fadeSeconds)}%{opacity:1}`, '100%{opacity:0}']),
    keyframes('tally', [`0%,${at(runEnd + 0.9)}%{opacity:0}`, `${at(runEnd + 1.2)}%,${at(duration - fadeSeconds)}%{opacity:1}`, '100%{opacity:0}']),
    keyframes('next', [`0%,${at(runEnd + 1.8)}%{opacity:0}`, `${at(runEnd + 2.1)}%,${at(duration - fadeSeconds)}%{opacity:1}`, '100%{opacity:0}']),
    `.finale{opacity:0;animation:finale ${duration}s linear infinite}.tally{opacity:0;animation:tally ${duration}s steps(1) infinite}.next{opacity:0;animation:next ${duration}s steps(1) infinite}`,
    `.headline{font:900 44px 'Courier New',monospace;fill:#57da69;letter-spacing:8px}`,
    `.line{font:700 18px 'Courier New',monospace;fill:#e6edf3;letter-spacing:3px}`,
    `.accent{font:900 20px 'Courier New',monospace;fill:#D7263D;letter-spacing:4px}`,
    `.banner{opacity:0;animation:banner ${duration}s linear infinite}`,
    `.big{font:900 30px 'Courier New',monospace;fill:#eeeeff;letter-spacing:8px}`,
    `.digits{font:900 34px 'Courier New',monospace;fill:#57da69;letter-spacing:2px}`,
    `.caption{font:700 11px 'Courier New',monospace;fill:#7d8590;letter-spacing:3px}`,
    `.small{font:700 15px 'Courier New',monospace;fill:#e6edf3;letter-spacing:1px}`,
  )

  const panel = (x, w) => `<rect x="${x}" y="${viewHeight + 6}" width="${w}" height="${barHeight - 12}" fill="#0d1117" stroke="#30363d" stroke-width="2"/>`
  const avatarX = 664
  const avatarY = viewHeight + 8
  const avatarSize = 64

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${user}'s 3D contribution graph, which turns into a retro first-person run through a maze built from it, blasting a year of contributions.">
<title>Contribution run</title>
<style>${styles.join('')}</style>
<defs>
<pattern id="mortar" width="16" height="30" patternUnits="userSpaceOnUse"><rect width="16" height="3" y="27" fill="#000" opacity=".35"/></pattern>
<linearGradient id="ceiling" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05050c"/><stop offset="1" stop-color="#1c1f2a"/></linearGradient>
<linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14120f"/><stop offset="1" stop-color="#3a2f22"/></linearGradient>
<radialGradient id="hurt" cx=".5" cy=".5" r=".7"><stop offset=".5" stop-color="#ff3b30" stop-opacity="0"/><stop offset="1" stop-color="#ff3b30"/></radialGradient>
<pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="2" fill="#000" opacity=".18"/></pattern>
</defs>
<rect width="${width}" height="${height}" fill="#00000f"/>
<g class="graph"><svg class="t3" width="${width}" height="${height}" viewBox="0 0 1280 850">${graph.body}</svg></g>
<g class="banner"><text class="big" x="${width / 2}" y="${height / 2}" text-anchor="middle">ENTERING ${year}</text></g>
<g class="reveal">
<svg width="${width}" height="${viewHeight}" overflow="hidden"><g class="walk">
<rect x="-20" y="-20" width="${width + 40}" height="${horizon + 20}" fill="url(#ceiling)"/>
<rect x="-20" y="${horizon}" width="${width + 40}" height="${horizon + 30}" fill="url(#floor)"/>
<g shape-rendering="crispEdges">${columnElements.join('')}</g>
<g shape-rendering="crispEdges">${spriteElements.join('')}</g>
</g>
<g class="kick" shape-rendering="crispEdges"><g class="fire">${muzzleFlash(viewHeight)}</g>${blaster(viewHeight + 4)}</g>
<rect class="hit" width="${width}" height="${viewHeight}" fill="url(#hurt)"/>
</svg>
<rect y="${viewHeight}" width="${width}" height="${barHeight}" fill="#161b22"/>
<rect y="${viewHeight}" width="${width}" height="3" fill="#30363d"/>
${panel(8, 240)}${panel(256, 148)}${panel(412, 236)}${panel(656, 176)}
<text class="caption" x="128" y="${viewHeight + 68}" text-anchor="middle">CONTRIBUTIONS BLASTED</text>
${scores.join('\n')}
<text class="caption" x="330" y="${viewHeight + 68}" text-anchor="middle">WEEK</text>
${weekLabels.join('\n')}
<text class="small" x="530" y="${viewHeight + 30}" text-anchor="middle">${calendar.totalContributions} IN ${year}</text>
<text class="small" x="530" y="${viewHeight + 52}" text-anchor="middle">BEST DAY ${best}</text>
<text class="caption" x="530" y="${viewHeight + 68}" text-anchor="middle">CONCIV.DEV</text>
<svg x="${avatarX}" y="${avatarY}" width="${avatarSize}" height="${avatarSize}" overflow="hidden"><g class="face"><image href="${avatar}" xlink:href="${avatar}" width="${avatarSize}" height="${avatarSize}" style="image-rendering:pixelated" preserveAspectRatio="xMidYMid slice"/></g><rect class="grin" width="${avatarSize}" height="${avatarSize}" fill="#ffd33d"/><rect class="hit" width="${avatarSize}" height="${avatarSize}" fill="#ff3b30"/></svg>
<text class="small" x="${avatarX + avatarSize + 52}" y="${viewHeight + 34}" text-anchor="middle">${user.toUpperCase().slice(0, 9)}</text>
<text class="caption" x="${avatarX + avatarSize + 52}" y="${viewHeight + 54}" text-anchor="middle" style="letter-spacing:1px">ON THE RUN</text>
</g>
<g class="finale"><rect width="${width}" height="${height}" fill="#00000f" opacity=".92"/>
<text class="headline" x="${width / 2}" y="${height / 2 - 70}" text-anchor="middle">${year} CLEARED</text>
<g class="tally"><text class="line" x="${width / 2}" y="${height / 2 - 20}" text-anchor="middle">${calendar.totalContributions} CONTRIBUTIONS BLASTED</text>
<text class="line" x="${width / 2}" y="${height / 2 + 12}" text-anchor="middle">${kills.length}/${monsters.length} SKILL BOSSES DOWN · BEST DAY ${best}</text></g>
<g class="next"><text class="accent" x="${width / 2}" y="${height / 2 + 66}" text-anchor="middle">NEXT LEVEL: ${Number(year) + 1} · BUILDING CONCIV.DEV</text></g></g>
<rect width="${width}" height="${height}" fill="url(#scanlines)"/>
</svg>
`
}

if (!token) throw new Error('Set GITHUB_TOKEN')
const calendar = await fetchCalendar()
const [avatar, graph, skills] = await Promise.all([fetchAvatar(calendar.avatarUrl), readGraph(graphFile), readSkills(skillsFile)])
await writeFile(output, render(calendar, avatar, graph, skills))
console.log(`wrote ${output}: ${calendar.weeks.length} weeks, ${calendar.totalContributions} contributions`)
