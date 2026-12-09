'use strict';

function openBellmarchEditor(scenario, onChange, pickTile) {
  var district = scenario.district;
  var quest = district.quest;
  var dialog = document.createElement('dialog');
  dialog.className = 'bellmarch-graph';
  dialog.setAttribute('aria-label','Bellmarch NPCs and quest graph');
  var toolbar = document.createElement('div');
  var workspace = document.createElement('div');
  workspace.className = 'bellmarch-graph-workspace';
  var board = document.createElement('div');
  board.className = 'bellmarch-graph-board';
  workspace.append(board);
  var fields = document.createElement('div');
  fields.className = 'bellmarch-graph-fields';
  var status = document.createElement('p');
  status.setAttribute('role','status');
  dialog.append(toolbar,workspace,fields,status);
  document.body.append(dialog);
  var selected = quest.start;
  var mode = 'quest';
  var npcId = district.npcs[0]?.id;
  var anchorId = Object.keys(district.anchors)[0];
  var minute = 540;

  function save() {
    onChange();
    var errors = validateBellmarch(scenario);
    status.textContent = errors.length ? errors.join(' · ') : 'District data is valid.';
  }
  function button(parent,label,action) {
    var entry = document.createElement('button');
    entry.type = 'button';
    entry.textContent = label;
    entry.onclick = action;
    parent.append(entry);
    return entry;
  }
  function control(parent,label,input,change) {
    var wrapper = document.createElement('label');
    wrapper.textContent = label;
    wrapper.append(input);
    parent.append(wrapper);
    input.onchange = () => { change(input.value); save(); };
    return input;
  }
  function text(parent,label,value,change,type = 'text') {
    var input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
    if (input.tagName === 'INPUT') input.type = type;
    input.value = value ?? '';
    return control(parent,label,input,change);
  }
  function select(parent,label,value,options,change) {
    var input = document.createElement('select');
    options.forEach(([key,name]) => input.add(new Option(name,key)));
    input.value = value ?? '';
    return control(parent,label,input,change);
  }
  function ID(base, ids) {
    var index = 1;
    while (ids.includes(base + '-' + index)) index++;
    return base + '-' + index;
  }
  function drawBoard() {
    board.replaceChildren();
    var width = Math.max(1220,...quest.nodes.map(node => (node.x || 18) + 205));
    var height = Math.max(240,...quest.nodes.map(node => (node.y || 18) + 80));
    board.style.width = width + 'px';
    board.style.height = height + 'px';
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    board.append(canvas);
    var ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#d6a968';
    ctx.lineWidth = 2;
    var nodes = new Map(quest.nodes.map(node => [node.id,node]));
    quest.nodes.forEach(node => bellmarchNodeLinks(node).forEach(id => {
      var next = nodes.get(id);
      if (!next) return;
      var x = (node.x ?? 18) + 168, y = (node.y ?? 18) + 14;
      var toX = next.x ?? 18, toY = (next.y ?? 18) + 14;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.bezierCurveTo(x + 36,y,toX - 36,toY,toX,toY);
      ctx.stroke();
    }));
    quest.nodes.forEach(node => {
      var entry = button(board,node.id + ' · ' + node.kind,() => { selected = node.id; render(); });
      entry.className = 'bellmarch-graph-node';
      entry.style.left = (node.x ?? 18) + 'px';
      entry.style.top = (node.y ?? 18) + 'px';
      entry.setAttribute('aria-pressed',String(selected === node.id));
      entry.onpointerdown = event => {
        var origin = [event.clientX,event.clientY,node.x ?? 18,node.y ?? 18];
        entry.setPointerCapture(event.pointerId);
        entry.onpointermove = move => {
          if (!move.buttons) return;
          entry.style.left = Math.max(0,origin[2] + move.clientX - origin[0]) + 'px';
          entry.style.top = Math.max(0,origin[3] + move.clientY - origin[1]) + 'px';
        };
        entry.onpointerup = () => {
          node.x = parseInt(entry.style.left,10);
          node.y = parseInt(entry.style.top,10);
          entry.onpointermove = null;
          selected = node.id;
          render();
          save();
        };
      };
    });
  }
  function graphFields() {
    var node = quest.nodes.find(entry => entry.id === selected);
    var nodeOptions = [['','End'],...quest.nodes.map(entry => [entry.id,entry.id])];
    var locations = Object.entries(district.anchors).map(([key,anchor]) => [key,anchor.name]);
    button(fields,'Add node',() => {
      var id = ID('node',quest.nodes.map(entry => entry.id));
      quest.nodes.push({id,kind:'objective',x:32 + (quest.nodes.length % 4) * 242,y:110 + Math.floor(quest.nodes.length / 4) * 56,text:''});
      selected = id;
      render(); save();
    });
    if (!node) return;
    button(fields,'Set as start',() => { quest.start = node.id; save(); });
    button(fields,'Remove selected node',() => {
      if (quest.nodes.length === 1) return;
      quest.nodes = quest.nodes.filter(entry => entry !== node);
      if (quest.start === node.id) quest.start = quest.nodes[0].id;
      selected = quest.start;
      render(); save();
    });
    select(fields,'Node type',node.kind,BELLMARCH_NODE_TYPES.map(kind => [kind,kind]),value => { node.kind = value; render(); });
    select(fields,'Location',node.anchor,[['','None'],...locations],value => { node.anchor = value || undefined; });
    select(fields,'Speaker or escort',node.npc,[['','None'],...district.npcs.map(npc => [npc.id,npc.name])],value => { node.npc = value || undefined; });
    text(fields,'Opens at (HH:MM)',node.start === undefined ? '' : bellmarchTime(node.start),value => { node.start = asMinute(value); },'time');
    text(fields,'Closes at (HH:MM)',node.end === undefined ? '' : bellmarchTime(node.end),value => { node.end = asMinute(value); },'time');
    text(fields,'Text',node.text,value => { node.text = value; },'textarea');
    text(fields,'Fallback text',node.fallback,value => { node.fallback = value; },'textarea');
    if (node.kind === 'scene') text(fields,'Scene cues, one per line',(node.cues || []).join('\n'),
      value => { node.cues = value.split('\n').filter(Boolean); },'textarea');
    select(fields,'Next node',node.next,nodeOptions,value => { node.next = value; drawBoard(); });
    if (node.kind === 'branch' || node.kind === 'reveal') text(fields,'Quest flag',node.flag,value => { node.flag = value; });
    if (node.kind === 'branch') select(fields,'If flag is absent',node.otherwise,nodeOptions,
      value => { node.otherwise = value; drawBoard(); });
    text(fields,'Deadline minute from day 1',node.expires,value => { node.expires = value === '' ? undefined : Number(value); },'number');
    select(fields,'If deadline passes',node.expiredNext,nodeOptions,value => { node.expiredNext = value; drawBoard(); });
    if (node.kind === 'dialogue') {
      (node.choices ||= []).forEach((choice,index) => {
        text(fields,'Choice ' + (index + 1),choice.label,value => { choice.label = value; });
        select(fields,'Choice target ' + (index + 1),choice.next,nodeOptions,value => { choice.next = value; drawBoard(); });
        button(fields,'Remove choice ' + (index + 1),() => { node.choices.splice(index,1); render(); save(); });
      });
      button(fields,'Add dialogue choice',() => { node.choices.push({label:'Continue',next:''}); render(); save(); });
    }
  }
  function asMinute(value) {
    if (!value) return undefined;
    var [hour,min] = value.split(':').map(Number);
    return hour * 60 + min;
  }
  function npcFields() {
    var npc = district.npcs.find(entry => entry.id === npcId);
    var locations = Object.entries(district.anchors).map(([key,anchor]) => [key,anchor.name]);
    select(fields,'NPC',npcId,district.npcs.map(entry => [entry.id,entry.name]),value => { npcId = value; render(); });
    button(fields,'Add named NPC',() => {
      var id = ID('resident',district.npcs.map(entry => entry.id));
      district.npcs.push({id,name:'New resident',refuge:anchorId,schedule:[{minute:0,anchor:anchorId}]});
      npcId = id; render(); save();
    });
    if (npc) {
      text(fields,'Name',npc.name,value => { npc.name = value; });
      text(fields,'Habit dialogue',npc.habitLine,value => { npc.habitLine = value; },'textarea');
      select(fields,'Refuge',npc.refuge,locations,value => { npc.refuge = value; });
      npc.schedule.forEach((stop,index) => {
        text(fields,'Stop ' + (index + 1) + ' time',bellmarchTime(stop.minute),value => { stop.minute = asMinute(value) ?? -1; },'time');
        select(fields,'Stop ' + (index + 1) + ' location',stop.anchor,locations,value => { stop.anchor = value; });
        button(fields,'Remove stop ' + (index + 1),() => { npc.schedule.splice(index,1); render(); save(); });
      });
      button(fields,'Add stop',() => {
        npc.schedule.push({minute:Math.min(1439,(npc.schedule.at(-1)?.minute || 0) + 60),anchor:anchorId});
        render(); save();
      });
    }
    text(fields,'Preview time',bellmarchTime(minute),value => { minute = asMinute(value) || 0; render(); },'time');
    text(fields,'Schedule preview',district.npcs.map(entry => entry.name + ' · ' +
      district.anchors[bellmarchStop(entry,{minute,npcs:{}})]?.name).join('\n'),() => {},'textarea').readOnly = true;
  }
  function locationFields() {
    var anchor = district.anchors[anchorId];
    select(fields,'Location',anchorId,Object.entries(district.anchors).map(([key,item]) => [key,item.name]),
      value => { anchorId = value; render(); });
    button(fields,'Add location',() => {
      anchorId = ID('location',Object.keys(district.anchors));
      district.anchors[anchorId] = {name:'New location',cell:[...district.entry[0]]};
      render(); save();
    });
    text(fields,'Name',anchor.name,value => { anchor.name = value; });
    ['Row','Column'].forEach((label,index) =>
      text(fields,label,anchor.cell[index],value => { anchor.cell[index] = value === '' ? -1 : Number(value); },'number'));
    button(fields,'Pick location on map',() => {
      dialog.close();
      pickTile(cell => {
        anchor.cell = cell;
        openBellmarchEditor(scenario,onChange,pickTile);
      });
    });
  }
  function render() {
    fields.replaceChildren();
    workspace.hidden = mode !== 'quest';
    if (mode === 'quest') { drawBoard(); graphFields(); }
    else if (mode === 'npc') npcFields();
    else locationFields();
  }
  [['quest','Quest graph'],['npc','NPC routines'],['location','Map locations']].forEach(([key,label]) =>
    button(toolbar,label,() => { mode = key; render(); }));
  button(toolbar,'Validate district',save);
  button(toolbar,'Close',() => dialog.close());
  dialog.onclose = () => { save(); dialog.remove(); };
  render();
  save();
  dialog.showModal();
}
