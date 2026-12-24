import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import com.fasterxml.jackson.databind.*;
import org.neo4j.dbms.api.DatabaseManagementServiceBuilder;
import org.neo4j.configuration.GraphDatabaseSettings;
import org.neo4j.graphdb.*;

// The database lock enforces a single writer. Never touch the old incident labels.
public final class SignalProjection {
 static final Label SIGNAL=Label.label("DDopsSignal");
 static final String SCOPE="ddops-local-signals-v1";
 static final ObjectMapper mapper=new ObjectMapper();
 static String id(JsonNode row,String name) {
  String id=row.path(name).asText();
  if(!id.matches("[0-9a-f]{24}"))throw new IllegalArgumentException("identity");
  return id;
 }
 static void props(Entity e,JsonNode row){
  row.fields().forEachRemaining(p->{
   var x=p.getValue();
   if(x.isTextual())e.setProperty(p.getKey(),x.asText());
   else if(x.isIntegralNumber())e.setProperty(p.getKey(),x.asLong());
   else if(x.isNumber())e.setProperty(p.getKey(),x.asDouble());
   else throw new IllegalArgumentException("non scalar");
  });
  e.setProperty("scope",SCOPE);
 }
 static void write(GraphDatabaseService db,JsonNode doc){
  if(!SCOPE.equals(doc.path("scope").asText())||!doc.path("nodes").isArray()||!doc.path("edges").isArray()
    ||doc.get("nodes").size()>1500||doc.get("edges").size()>3000)throw new IllegalArgumentException("envelope");
  try(var tx=db.beginTx()){
   Map<String,Node> existing=new HashMap<>(),live=new HashMap<>();
   Map<String,Relationship> old=new HashMap<>();
   try(var cursor=tx.findNodes(SIGNAL,"scope",SCOPE)){
    while(cursor.hasNext()){
     Node n=cursor.next();existing.put((String)n.getProperty("id"),n);
     try(var rels=n.getRelationships(Direction.OUTGOING)){
      for(var r:rels)if(owns(r))old.put((String)r.getProperty("id"),r);
     }
    }
   }
   for(JsonNode row:doc.get("nodes")){
    var key=id(row,"id");var kind=row.path("kind").asText();
    if(!kind.matches("[A-Za-z]{2,24}")||live.containsKey(key))throw new IllegalArgumentException("node");
    Node n=existing.remove(key);
    if(n==null)n=tx.createNode(SIGNAL,Label.label(kind));
    props(n,row);live.put(key,n);
   }
   Set<String> seen=new HashSet<>();
   for(JsonNode row:doc.get("edges")){
    String key=id(row,"id"),type=row.path("rel").asText();
    Node a=live.get(id(row,"a")),b=live.get(id(row,"b"));
    if(!type.matches("[A-Z_]{2,24}")||!seen.add(key)||a==null||b==null)throw new IllegalArgumentException("edge");
    Relationship r=old.remove(key);
    if(r==null)r=a.createRelationshipTo(b,RelationshipType.withName(type));
    if(!r.getStartNode().equals(a)||!r.getEndNode().equals(b)||!r.getType().name().equals(type))throw new IllegalArgumentException("relationship");
    props(r,row);
   }
   old.values().forEach(Relationship::delete);
   for(Node n:existing.values())if(!n.hasRelationship())n.delete();
   tx.commit();
  }
 }
 static boolean owns(Relationship r){
  return SCOPE.equals(r.getProperty("scope",null))&&SCOPE.equals(r.getEndNode().getProperty("scope",null));
 }
 static Map<String,Object> values(Entity e){
  var m=new HashMap<String,Object>(e.getAllProperties());m.remove("scope");return m;
 }
 static Object read(GraphDatabaseService db,String rev){
  List<Object> nodes=new ArrayList<>(),edges=new ArrayList<>();
  try(var tx=db.beginTx();var cursor=tx.findNodes(SIGNAL,"scope",SCOPE)){
   while(cursor.hasNext()){
    Node n=cursor.next();nodes.add(values(n));
    try(var rels=n.getRelationships(Direction.OUTGOING)){
     for(var r:rels)if(owns(r))edges.add(values(r));
    }
   }
   tx.commit();
  }
  return Map.of("nodes",nodes,"edges",edges,"revision",rev,"scope",SCOPE);
 }
 public static void main(String[] args)throws Exception{
  var service=new DatabaseManagementServiceBuilder(Path.of(args[0]).toAbsolutePath())
   .setConfig(GraphDatabaseSettings.pagecache_memory,32L*1024*1024)
   .setConfig(GraphDatabaseSettings.preallocate_logical_logs,false).build();
  var db=service.database("neo4j");
  var output=new PrintWriter(new OutputStreamWriter(System.out,StandardCharsets.UTF_8),true);
  String revision="";
  try(var input=new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8))){
   for(String line;(line=input.readLine())!=null;){
    try{
     JsonNode doc=mapper.readTree(line);
     String key=id(doc,"revision");
     if(!revision.equals(key)){write(db,doc);revision=key;}
     output.println(mapper.writeValueAsString(read(db,key)));
    }catch(Exception e){revision="";output.println("{\"error\":\"Projection rejected\"}");}
   }
  }finally{service.shutdown();}
 }
}
