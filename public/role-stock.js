import('/role-display.mjs').then(display=>{
 window.roleDisplay=display;
 if(typeof db!=='undefined'&&db?.items?.length&&typeof render==='function')render();
});
