// Keep the vector canvas outside Leaflet's rotated panes. Both renderers share
// centre/scale/bearing, so labels stay readable and overlays keep their coordinates.
(function(root){
    const Layer=L.Layer.extend({
        initialize(options){L.setOptions(this,options);this._frame=null;},
        onAdd(map){
            this._map=map;this._size=null;
            this._container=L.DomUtil.create('div','navigation-vector-basemap',map.getContainer());
            const center=map.getCenter();
            this._gl=new maplibregl.Map({container:this._container,style:this.options.style,center:[center.lng,center.lat],zoom:map.getZoom()-1,bearing:-(map.getBearing?.()||0),pitch:0,interactive:false,attributionControl:false});
            this._sync();
        },
        onRemove(){
            if(this._frame!==null)L.Util.cancelAnimFrame(this._frame);this._frame=null;
            this._gl?.remove();this._gl=null;L.DomUtil.remove(this._container);this._container=null;this._map=null;
        },
        getEvents(){return {move:this._schedule,zoom:this._schedule,rotate:this._schedule,resize:this._schedule,viewreset:this._schedule};},
        _schedule(){if(this._frame===null)this._frame=L.Util.requestAnimFrame(this._sync,this);},
        _sync(){
            this._frame=null;if(!this._map||!this._gl)return;
            const center=this._map.getCenter(),size=this._map.getSize();
            if(!this._size||size.x!==this._size.x||size.y!==this._size.y){this._size={x:size.x,y:size.y};this._gl.resize();}
            this._gl.jumpTo({center:[center.lng,center.lat],zoom:this._map.getZoom()-1,bearing:-(this._map.getBearing?.()||0),pitch:0});
        },
        getMaplibreMap(){return this._gl;},
        getAttribution(){return '<a href="https://openfreemap.org/">OpenFreeMap</a> | <a href="https://openmaptiles.org/">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';}
    });
    root.createNavigationVectorLayer=options=>new Layer(options);
})(window);
