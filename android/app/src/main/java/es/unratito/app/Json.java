package es.unratito.app;
import org.json.*;
final class Json {
    static JSONObject object(Object... values){JSONObject o=new JSONObject();try{for(int i=0;i<values.length;i+=2)o.put((String)values[i],values[i+1]);}catch(JSONException e){throw new IllegalArgumentException(e);}return o;}
    static JSONObject parse(String s){try{return new JSONObject(s);}catch(JSONException e){throw new IllegalArgumentException(e);}}
    static JSONObject child(JSONObject o,String key){JSONObject child=o.optJSONObject(key);return child==null?new JSONObject():child;}
}
