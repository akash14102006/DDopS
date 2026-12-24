import java.nio.file.Path;
import java.io.*;
import java.util.*;
import org.neo4j.dbms.api.DatabaseManagementServiceBuilder;
import org.neo4j.configuration.GraphDatabaseSettings;
import org.neo4j.graphdb.*;
import com.fasterxml.jackson.databind.ObjectMapper;

// Single-workspace embedded store, accessed only over the parent process pipes.
public class IncidentGraph {
 static final Label label=Label.label("DDopSEvidence");
 static final RelationshipType link=RelationshipType.withName("OBSERVED");
 static Node node(Transaction tx, String id, Map<String,Node> cache) {
  return cache.computeIfAbsent(id,key->{
   Node n=tx.findNode(label,"key",key);
   if(n==null){n=tx.createNode(label);n.setProperty("key",key);}
   return n;
  });
 }
 public static void main(String[] args) throws Exception {
  var home=Path.of("data/action-graph/incidents").toAbsolutePath();
  var service=new DatabaseManagementServiceBuilder(home)
   .setConfig(GraphDatabaseSettings.pagecache_memory,32L*1024*1024)
   .setConfig(GraphDatabaseSettings.preallocate_logical_logs,false).build();
  Runtime.getRuntime().addShutdownHook(new Thread(service::shutdown));
  var db=service.database("neo4j");
  var mapper=new ObjectMapper();
  try(var input=new BufferedReader(new InputStreamReader(System.in,java.nio.charset.StandardCharsets.UTF_8))){
   for(String line;(line=input.readLine())!=null;){
    String[][] edges=mapper.readValue(line,String[][].class);
    Map<String,Node> cache=new HashMap<>();
    try(Transaction tx=db.beginTx()){
     for(var pair:edges){
      Node a=node(tx,pair[0],cache),b=node(tx,pair[1],cache);
      boolean found=false;
      try(var links=a.getRelationships(Direction.OUTGOING,link)){
       for(var edge:links)if(edge.getEndNode().equals(b)){found=true;break;}
      }
      if(!found)a.createRelationshipTo(b,link);
     }
     tx.commit();
    }
    List<String[]> observed=new ArrayList<>();
    try(Transaction tx=db.beginTx()){
     try(var rels=tx.getAllRelationships()){
      for(var r:rels)if(r.isType(link)){
       String a=(String)r.getStartNode().getProperty("key"),b=(String)r.getEndNode().getProperty("key");
       if(cache.containsKey(a)&&cache.containsKey(b))observed.add(new String[]{a,b});
      }
     }
     tx.commit();
    }
    System.out.println(mapper.writeValueAsString(observed));
   }
  }finally{service.shutdown();}
 }
}
