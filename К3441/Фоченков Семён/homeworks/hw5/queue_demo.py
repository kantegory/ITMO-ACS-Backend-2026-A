"""Producer and consumer for the isolated Compose exercise."""
import os, sys, json, sqlite3
import pika

connection = pika.BlockingConnection(pika.ConnectionParameters(
    host="broker",credentials=pika.PlainCredentials("lab",os.environ["LAB_PASSWORD"]),
    connection_attempts=30,retry_delay=2))
ch = connection.channel()
ch.queue_declare(queue="rejected",durable=True)
ch.queue_declare(queue="jobs",durable=True,arguments={
    "x-dead-letter-exchange":"","x-dead-letter-routing-key":"rejected"})
if sys.argv[1]=="send":
    ch.confirm_delivery()
    msg = json.dumps(dict(pipeline_id=7,stage_index=0,task="score"))
    for body in (msg,msg,"{}"):
        ch.basic_publish("", "jobs",body,mandatory=True,properties=pika.BasicProperties(
            message_id="7-0-score",delivery_mode=2,content_type="application/json"))
    print("confirmed=3")
else:
    db=sqlite3.connect("/data/inbox.db")
    db.execute("CREATE TABLE IF NOT EXISTS inbox (id text primary key, body text not null)")
    for _ in range(3):
        method,props,body=ch.basic_get("jobs",auto_ack=False)
        if method is None:
            raise RuntimeError("queue empty")
        try:
            msg=json.loads(body)
            if not isinstance(msg,dict) or not {"pipeline_id","stage_index","task"} <= msg.keys():
                raise ValueError
        except ValueError:
            ch.basic_nack(method.delivery_tag,requeue=False)
            print("rejected")
            continue
        with db:
            inserted=db.execute("insert or ignore into inbox values (?,?)",
                                (props.message_id,body.decode())).rowcount
        ch.basic_ack(method.delivery_tag)
        print("accepted" if inserted else "duplicate")
    print("rows",db.execute("select count(*) from inbox").fetchone()[0])
    for name in ["jobs","rejected"]:
        print(name,ch.queue_declare(queue=name,passive=True).method.message_count)
connection.close()
