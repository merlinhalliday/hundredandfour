const $ = id => document.getElementById(id)
const currentYear = () => new Date().getFullYear()
let year = currentYear()
let email = localStorage.getItem("104.email") || ""
let other = "", selected = "", editing = null
let weekends, data, currentPair
const friendsPath = "/104/friends/"
const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")
const pad = n => String(n).padStart(2,"0")
const clock = minutes => pad(Math.floor(minutes/60)) + ":" + pad(minutes%60)
const minutes = value => Number(value.slice(0,2))*60 + Number(value.slice(3))
const iso = d => d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())
const DAY = 24*60
let group = []

// Clip each activity at midnight for display. Keep the original for editing either half.
function plansFor(calendar,pair,index) {
  const segments = []
  for (const plan of calendar.plans) {
    const origin = pair.indexOf(plan.day)
    if (origin<0 || origin>index) continue
    const offset = (index-origin)*DAY
    const start = Math.max(0,plan.start-offset)
    const end = Math.min(DAY,plan.end-offset)
    if (end>start) segments.push({plan,start,end})
  }
  return segments.sort((a,b)=>a.start-b.start)
}

function friendsBusy(day) {
  return group.filter(name=>data.busy[name].includes(day))
}
const mine = () => data.calendars[email]
function node(tag,text,css="") {
  const el = document.createElement(tag)
  el.textContent = text
  el.className = css
  return el
}
function button(text,action,css="") {
  const el = node("button",text,css)
  el.onclick = action
  return el
}
function options(select,items,value) {
  select.replaceChildren(...items.map(([key,label]) => new Option(label,key)))
  select.value = value
}
function pairs(y) {
  const result = []
  let sat = new Date(y,0,1,12)
  sat.setDate(1 + (sat.getDay() === 0 ? -1 : 6-sat.getDay()))
  while (sat.getFullYear() <= y) {
    const sun = new Date(sat)
    sun.setDate(sat.getDate()+1)
    result.push([iso(sat),iso(sun)])
    sat.setDate(sat.getDate()+7)
  }
  return result
}

// An editable example in memory. Opening a real planner always starts with its own data.
function example() {
  const tags = {Water:"#69bde6",Friends:"#ff8159",Trips:"#ffc64e",Projects:"#b09ae7",Family:"#96cba2"}
  const titles = ["Swim","Lunch","Camping","Build","Visit","Reading"]
  const plans = []
  weekends.flat().forEach((day,i) => {
    if ((i*19)%31 < 12) return
    const index = (i*13 + Math.floor(i/7))%6
    const duration = [180,300,540,240,720,360,480][i%7]
    plans.push({id:i+1,day,start:480,end:480+duration,title:titles[index],
      description:"",tag:Object.keys(tags)[index] || ""})
    if (duration <= 360 && i%3 === 0)
      plans.push({id:200+i,day,start:960,end:1200,title:"Dinner",tag:"Friends",description:""})
  })
  const days = weekends.flat()
  const busy = {
    "Alex (example)":days.filter((_,i)=>i%4===0),
    "Sam (example)":days.filter((_,i)=>i%5===2)
  }
  return {calendars:{"":{tags,plans}},friends:[],received:[],sent:[],busy}
}
function warn(message) {
  const alert = $("notice")
  const dialog = document.querySelector("dialog[open]")
  const container = dialog || document.body
  container.append(alert)
  alert.textContent = message
  alert.hidden = false
  alert.scrollIntoView({block:"nearest"})
}
async function request(action,values={}) {
  $("notice").hidden = true
  try {
    const response = await fetch("/104/api/"+action, {
      method:"POST",headers:{"Content-Type":"application/json","X-Planner":"104"},
      body:JSON.stringify({email,...values})
    })
    if (response.ok) return response.status === 204 ? true : await response.json()
    const problem = response.headers.get("content-type")?.includes("json") && await response.json()
    warn(problem.error || "Could not complete that request. Check the details and try again.")
  } catch (error) {
    warn("Connection lost. Check your connection and reload to confirm what was saved.")
  }
  return null
}
let revision = 0
async function loadYear(y,friend="",view="",filter=group) {
  const version = ++revision
  const result = email ? await request("year",{year:y,other:friend,group:filter}) : null
  if (version !== revision || (email && !result)) return false
  year = y
  weekends = pairs(year)
  other = friend
  selected = view
  data = result || example()
  group = filter.filter(name=>Object.hasOwn(data.busy,name))
  draw()
  return true
}
function draw() {
  const today = iso(new Date())
  $("year").textContent = year
  $("previous").disabled = year <= 1900
  $("next").disabled = year >= 2200
  $("account").textContent = email ? "Sign out" : "Open my year ↗"
  $("account").classList.toggle("dark", !email)
  $("people").hidden = !email
  $("people").textContent = "Friends" + (data.received.length ? " ("+data.received.length+")" : "")
  $("owner").textContent = email ? "My year" : "Example year"
  if (data.friends.length) {
    const select = node("select","")
    select.setAttribute("aria-label","Whose year")
    options(select,[["","My year"],...data.friends.map(f=>[f,f])],selected)
    select.onchange = () => loadYear(year,select.value,select.value,[])
    $("owner").replaceChildren(select)
  }
  $("filter").classList.toggle("active",group.length>0)
  $("filterText").textContent = group.length ? "You + "+group.length : "Friends filter"
  $("filter").title = group.length ? "Comparing with "+group.join(", ") : "Find days together"
  const calendar = data.calendars[selected || email]
  const root = $("calendar")
  root.replaceChildren()
  let free = 0, previousMonth = ""
  for (const pair of weekends) {
    const tiles = node("div","","pair")
    pair.forEach((day,i) => {
      const month = Number(day.slice(5,7))
      const num = Number(day.slice(-2))
      const first = month !== previousMonth
      if (!i || first) {
        const label = node("span",first ? months[month-1] : "","month")
        label.dataset.month = months[month-1]
        label.classList.toggle("first",first)
        label.classList.toggle("split",!!i)
        tiles.append(label)
      }
      previousMonth = month
      const plans = plansFor(calendar,pair,i)
      const busy = friendsBusy(day)
      const available = !plans.length && !busy.length
      if (available && day.startsWith(String(year))) free++
      const square = button("",()=>openWeekend(pair,day),"day")
      square.classList.toggle("available",group.length>0 && available)
      square.classList.toggle("unavailable",group.length>0 && !available)
      const titles = plans.map(p=>p.plan.title).join(", ")
      square.title = (i?"Sun ":"Sat ")+num+" "+months[month-1]+" · "+
        (titles || (group.length ? (available ? "All free" : "You're free") : "Free"))
      if (busy.length) square.title += " · Busy: "+busy.join(", ")
      square.setAttribute("aria-label",square.title)
      square.classList.toggle("today",day===today)
      if (day===today) square.setAttribute("aria-current","date")
      square.classList.toggle("busy",!!plans.length)
      square.append(node("time",num))
      const total = plans.reduce((sum, plan) => sum + plan.end - plan.start, 0)
      for (const {plan,start,end} of plans) {
        const amount = end - start
        const colour = calendar.tags[plan.tag] || "#ffffff"
        const block = node("span","","block")
        block.style.backgroundColor = colour
        block.style.height = (100*amount/total)+"%"
        block.dataset.title = plan.title
        const [r,g,b] = colour.slice(1).match(/../g).map(x=>parseInt(x,16))
        // Choose whichever text colour has the higher contrast against this tag.
        const [red,green,blue] = [r,g,b].map(channel=>{
          const v = channel/255
          return v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4
        })
        block.style.color = red*.2126+green*.7152+blue*.0722 < .179 ? "white" : "black"
        square.prepend(block)
      }
      tiles.append(square)
    })
    root.append(tiles)
  }
  $("summary").textContent = free+(group.length ? " all free" : " free days")
  $("key").replaceChildren()
  const freeKey = group.length ? ["All free","#78d8ad"] : ["Free","var(--grey)"]
  for (const [name,colour] of [freeKey,["Untagged","#fff"],...Object.entries(calendar.tags)]) {
    const label = node("span",name)
    const dot = node("i","","swatch")
    dot.style.background = colour
    label.prepend(dot)
    $("key").append(label)
  }
  fit()
}

// Try every possible number of pairs per row. Pick the largest square that fits both dimensions.
function fit() {
  if (!weekends || $("planner").hidden) return
  const area = $("space"), grid = $("calendar")
  const gap = innerWidth <= 760 ? 6 : 14
  const label = parseFloat(getComputedStyle(grid.firstChild).paddingTop)
  const bounds = area.getBoundingClientRect()
  let best = 0, columns = 1
  for (let n=1; n<=weekends.length; n++) {
    const width = (bounds.width-(n-1)*gap-2*n)/(2*n)
    const height = bounds.height/Math.ceil(weekends.length/n)-label
    const size = Math.min(width,height)
    if (size>best) { best=size; columns=n }
  }
  const size = Math.max(1,Math.floor(best))
  grid.style.setProperty("--cols",columns)
  grid.style.setProperty("--size",size+"px")
  grid.style.setProperty("--gap",gap+"px")
  Array.from(grid.children).forEach((pair,i)=>{
    pair.classList.toggle("rowEnd",(i+1)%columns===0)
    const label = pair.firstChild
    label.textContent = i%columns===0 || label.classList.contains("first") ? label.dataset.month : ""
  })
  // Reserve the corner for the date, even when a short activity sits at the top.
  for (const tile of grid.querySelectorAll(".busy")) {
    const date = tile.querySelector("time")
    const belowDate = date.offsetTop + date.offsetHeight + 3
    const first = tile.firstChild
    const solid = !group.length && first.offsetHeight >= belowDate
    date.style.backgroundColor = solid ? "transparent" : ""
    date.style.color = solid ? first.style.color : ""
    for (const band of tile.querySelectorAll(".block")) {
      const room = band.offsetHeight - Math.max(0,belowDate-band.offsetTop)
      band.textContent = size>=48 && room>=21 ? band.dataset.title : ""
    }
  }
}
new ResizeObserver(fit).observe($("space"))
$("previous").onclick = ()=>loadYear(year-1,other,selected)
$("next").onclick = ()=>loadYear(year+1,other,selected)
$("year").onclick = ()=>loadYear(currentYear(),other,selected)
document.querySelectorAll("dialog").forEach(dialog=>{
  dialog.querySelector(".close").onclick = ()=>dialog.close()
  dialog.onclose = ()=>$("notice").hidden=true
})
$("about").onclick = ()=>$("guide").showModal()

$("filter").onclick = ()=>{
  const names = email ? data.friends : Object.keys(data.busy)
  $("filterForm").hidden = !names.length
  $("addFriends").hidden = !!names.length
  $("choices").replaceChildren()
  for (const name of names) {
    const row = node("label",name,"check")
    const box = document.createElement("input")
    box.type = "checkbox"
    box.value = name
    box.checked = group.includes(name)
    row.prepend(box)
    $("choices").append(row)
  }
  $("availability").showModal()
}
$("addFriends").onclick = ()=>{
  $("availability").close()
  friendsPage()
}
async function applyFilter(names) {
  if (email) {
    if (!await loadYear(year,"","",names)) return
  } else {
    group = names
    draw()
  }
  $("availability").close()
}
$("filterForm").onsubmit = event=>{
  event.preventDefault()
  applyFilter(Array.from($("choices").querySelectorAll(":checked"),box=>box.value))
}
$("clearFilter").onclick = ()=>applyFilter([])
function signOut() {
  localStorage.removeItem("104.email")
  location.replace("/104/")
}
$("logout").onclick = signOut
$("account").onclick = ()=>email ? signOut() : $("login").showModal()
$("loginForm").onsubmit = async e=>{
  e.preventDefault()
  email = $("email").value.trim().toLowerCase()
  if (await loadYear(currentYear(),"","",[])) {
    localStorage.setItem("104.email",email)
    $("login").close()
  } else email = ""
}
function showPage(friends) {
  $("planner").hidden = friends
  $("sharing").hidden = !friends
  document.title = friends ? "104 · Friends" : "104 · Your weekends"
  const path = friends ? friendsPath : "/104/"
  if (location.pathname !== path) history.pushState(null,"",path)
  window.scrollTo(0,0)
}

async function showYear(friend="",day="") {
  const y = day ? Number(day.slice(0,4)) : year
  if (!await loadYear(y,friend,friend,[])) return
  showPage(false)
  fit()
  if (day) openWeekend(weekends.find(pair=>pair.includes(day)),day)
}

async function friendsPage() {
  const result = await request("friends",{today:iso(new Date())})
  if (!result) return
  showPage(true)
  $("identity").textContent = "Sharing as "+email
  const list = $("connections")
  list.replaceChildren()
  if (!result.friends.length) list.append(node("p","Accepted invitations will appear here."))
  for (const friend of result.friends.sort()) {
    const day = result.available[friend]
    const row = node("div","","friend")
    row.append(node("strong",friend))
    if (day) {
      const date = new Date(day+"T12:00:00")
      const label = date.toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",year:"numeric"})
      row.append(button(label+" ↗",()=>showYear(friend,day),"date"))
    } else row.append(node("span","No free day through 2200"))
    row.append(button("View year →",()=>showYear(friend),"dark"))
    row.append(button("Stop sharing",()=>share("remove",friend),"remove"))
    list.append(row)
  }
  $("invitations").replaceChildren()
  for (const group of ["received","sent"]) {
    for (const person of result[group]) {
      const row = node("div","","person")
      const incoming = group==="received"
      row.append(node("span",(incoming?"Invitation from ":"Pending · ")+person))
      if (incoming) row.append(button("Accept",()=>share("accept",person)))
      row.append(button(incoming?"Decline":"Cancel",()=>share("remove",person)))
      $("invitations").append(row)
    }
  }
}
$("people").onclick = friendsPage
$("back").onclick = ()=>showYear()
async function share(action,address) {
  if (await request(action,{other:address})) {
    $("inviteForm").reset()
    await friendsPage()
  }
}
$("inviteForm").onsubmit = e=>{
  e.preventDefault()
  share("invite",$("inviteEmail").value)
}
function openWeekend(pair,day) {
  currentPair = pair
  $("weekLabel").textContent = "Weekend "+(weekends.indexOf(pair)+1)+" / "+year+(email?"":" · Example")
  $("weekName").textContent = pair.map(d=>Number(d.slice(-2))+" "+months[Number(d.slice(5,7))-1]).join(" – ")
  const dates = pair.map((date,i)=>[date,(i?"Sun ":"Sat ")+Number(date.slice(-2))+" "+months[Number(date.slice(5,7))-1]])
  options($("day"),dates,day)
  options($("endDay"),dates,day)
  $("weekend").showModal()
  agenda()
  edit(day)
  $("weekend").scrollTop=0
}
function agenda() {
  $("compare").replaceChildren()
  if (data.friends.length) {
    const select = node("select","")
    select.setAttribute("aria-label","Compare calendars")
    options(select,[["","Just me"],...data.friends.map(f=>[f,"Me + "+f])],other)
    select.onchange = async ()=>{
      if (await loadYear(year,select.value,selected ? select.value : "")) agenda()
    }
    $("compare").append(select)
  }
  $("agenda").replaceChildren()
  for (const owner of other ? [email,other] : [email]) {
    const calendar = data.calendars[owner]
    const column = node("div","")
    if (other) column.append(node("p",owner===email?"Me":owner))
    currentPair.forEach((day,i)=>{
      const section = node("div","","agendaDay")
      section.append(node("strong",i?"Sunday":"Saturday"))
      const plans = plansFor(calendar,currentPair,i)
      if (!plans.length) section.append(node("span"," · Free"))
      const busy = friendsBusy(day)
      if (owner===email && busy.length) section.append(node("span","Busy: "+busy.join(", "),"busyWith"))
      for (const {plan,start,end} of plans) {
        const el = node(owner===email ? "button" : "div","","event")
        if (owner===email) {
          el.append(node("span","Edit","editLabel"))
          el.onclick = ()=>{
            edit(plan.day,plan)
            $("cancelEdit").onclick = ()=>{
              edit(day)
              el.focus()
            }
          }
        }
        el.style.setProperty("--tag",calendar.tags[plan.tag] || "#ddd")
        const time = start===0 && end===DAY ? "All day" : clock(start)+"–"+clock(end)
        const span = plan.end>DAY ? (i?" · From Sat":" · Into Sun") : ""
        el.append(node("small",time+span),node("b",plan.title),node("span",plan.description))
        if (plan.tag) el.append(node("span",plan.tag))
        section.append(el)
      }
      column.append(section)
    })
    $("agenda").append(column)
  }
}
function tagOptions(value) {
  options($("tag"),[["","Untagged"],...Object.keys(mine().tags).map(t=>[t,t])],value)
}
function edit(day,plan) {
  editing = plan?.id ?? null
  $("editor").reset()
  $("notice").hidden = true
  $("agenda").hidden = $("compare").hidden = !!plan
  $("cancelEdit").hidden = !plan
  $("day").value = day
  $("title").value = plan?.title || ""
  $("description").value = plan?.description || ""
  const full = !!plan && plan.start===0 && plan.end%DAY===0
  const overnight = plan && (plan.end>DAY || (!full && plan.end===DAY && day===currentPair[0]))
  $("endDay").value = overnight ? currentPair[1] : day
  $("start").value = clock(plan && !full ? plan.start : 540)
  $("end").value = clock(plan && !full ? plan.end%DAY : 600)
  $("allDay").checked = full
  updateTimes()
  tagOptions(plan?.tag || "")
  $("tagFields").hidden = true
  $("delete").hidden = !plan
  $("save").textContent = plan ? "Save changes" : "Add activity"
  $("editorTitle").textContent = (plan ? "Edit" : "Add")+(other?" my activity":" activity")
  if (plan) {
    $("weekend").scrollTop = 0
    $("title").focus({preventScroll:true})
  }
}
function updateTimes() {
  $("start").disabled = $("end").disabled = $("allDay").checked
  $("start").hidden = $("end").hidden = $("allDay").checked
}
$("allDay").onchange = updateTimes
$("day").onchange = ()=>{
  $("endDay").value = $("day").value
}
$("endDay").onchange = ()=>{
  if ($("endDay").value < $("day").value) $("day").value = $("endDay").value
}
$("newTag").onclick = ()=>{
  $("tagFields").hidden = !$("tagFields").hidden
  if (!$("tagFields").hidden) $("tagName").focus()
}
$("createTag").onclick = async ()=>{
  const name = $("tagName").value.trim(), colour = $("colour").value
  if (!name) return warn("Give the tag a name.")
  if (Object.hasOwn(mine().tags,name)) return warn("That tag already exists.")
  if (email && !await request("tag",{name,colour})) return
  mine().tags = {...mine().tags,[name]:colour}
  tagOptions(name)
  $("tagFields").hidden = true
  $("tagName").value = ""
  draw()
}
async function change(action,plan) {
  if (email) {
    if (!await request(action,plan)) return
    if (!await loadYear(year,other,selected)) return
  } else {
    const plans = mine().plans.filter(p=>p.id!==editing)
    if (action==="save") {
      plan.id = editing ?? Date.now()
      plans.push(plan)
    }
    mine().plans = plans.sort((a,b)=>a.start-b.start)
    draw()
  }
  $("weekend").close()
}
$("editor").onsubmit = e=>{
  e.preventDefault()
  const allDay = $("allDay").checked
  const overnight = $("day").value !== $("endDay").value
  const plan = {id:editing,day:$("day").value,title:$("title").value.trim(),
    description:$("description").value,tag:$("tag").value,
    start:allDay ? 0 : minutes($("start").value),
    end:(overnight ? DAY : 0) + (allDay ? DAY : minutes($("end").value))}
  if (!plan.title || plan.end<=plan.start) return warn("Enter a title and an end time after the start.")
  change("save",plan)
}
$("delete").onclick = ()=>change("delete",{id:editing})
function route() {
  if (location.pathname === friendsPath && email) friendsPage()
  else showYear()
}
window.onpopstate = route
route()
